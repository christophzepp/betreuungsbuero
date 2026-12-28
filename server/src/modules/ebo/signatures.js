'use strict';
const http=require('node:http');
const {pipeline}=require('node:stream/promises');
const {Readable}=require('node:stream');
const fs=require('node:fs');
const {check,InputError}=require('./exchange');
const store=require('./store');
const hostname=()=>process.env.EBO_DSS_HOST||'signatures';
const enabled=()=>!!process.env.EBO_DSS_TOKEN_FILE && ['signatures','127.0.0.1'].includes(hostname())
  && process.env.DEMO_PACKAGE_BUILD!=='1';

async function inspect(document,signature) {
  check(enabled(),'Der interne DSS-Prüfdienst ist deaktiviert.',409);
  const token=fs.readFileSync(process.env.EBO_DSS_TOKEN_FILE,'utf8').trim();
  check(/^[A-Za-z0-9._~+/-]{32,256}={0,2}$/.test(token),'Konfiguration des Prüfdienstes fehlt.',503);
  const signal=AbortSignal.timeout(90000);
  const req=http.request({hostname:hostname(),port:8092,path:'/inspect',method:'POST',agent:false,signal,headers:{
    Authorization:'Bearer '+token,'Content-Type':'application/octet-stream',
    'Content-Length':document.size+(signature?.size||0),'X-Document-Bytes':document.size
  }});
  try {
    const response=new Promise((resolve,reject)=>{req.once('response',resolve);req.once('error',reject);});
    const chunks=[document.bytes];if(signature)chunks.push(signature.bytes);
    const [res]=await Promise.all([response,pipeline(Readable.from(chunks),req,{signal})]);
    if(res.statusCode!==200){
      res.destroy();
      throw new InputError(res.statusCode===422?'Signatur oder Dokument nicht lesbar.':'DSS-Prüfung derzeit nicht möglich.',res.statusCode===422?422:503);
    }
    const parts=[];let total=0;
    for await(const part of res) {
      check((total+=part.length)<=2_000_000,'DSS-Bericht zu groß.',413);parts.push(part);
    }
    const result=JSON.parse(Buffer.concat(parts).toString('utf8'));
    check(result.mode==='offline'&&result.qesVerified===false&&result.sha256===document.sha256&&
      result.signatureHash===(signature?.sha256||'')&&Array.isArray(result.signatures)&&
      result.signatures.every(s=>typeof s.integrity==='boolean'&&typeof s.indication==='string')&&
      (!signature||result.signatures.length>0)&&(!result.signatures.length||typeof result.report==='string'),
      'Prüfbericht passt nicht zum Dokument.',409);
    return {checkedAt:new Date().toISOString(),document:document.id,signature:signature?.id||'',
      sha256:document.sha256,signatureHash:result.signatureHash,signatures:result.signatures,
      report:result.report||'',mode:'offline',qesVerified:false};
  }catch(e){
    req.destroy();
    if(e instanceof InputError)throw e;
    throw new InputError('DSS-Prüfdienst ist nicht erreichbar.',503);
  }
}
function select(e,id){
  const files=e.files.filter(f=>!f.receipt&&!f.original);
  const selected=files.find(f=>f.id===id);
  check(selected&&['prepared','inbox'].includes(e.kind),'Bitte ein gespeichertes Dokument wählen.');
  const detached=/\.(pkcs7|p7s)$/i.test(selected.name);
  const document=detached?files.find(f=>f.name===selected.name.replace(/\.(pkcs7|p7s)$/i,'')):selected;
  check(document&&(detached?/\.(pdf|tiff?)$/i:/\.pdf$/i).test(document.name),'Keine passende Inhaltsdatei für diese Signatur.');
  return {document,signature:detached?selected:null};
}
async function inspectFile({a,id,fid,body,req,change,reserve}) {
  check(body.confirm===true,'Bitte die lokale Prüfung bestätigen.');
  const e=store.get(a,id,body);
  const {document,signature}=select(e,fid);
  reserve(document.size+(signature?.size||0));
  const result=await inspect(store.file(a,e,document.id),signature?store.file(a,e,signature.id):null);
  return change(actor=>{
    check(!req.aborted&&actor.uid===a.uid,store.changes,409);
    const latest=store.get(actor,id,body);
    const signatureChecks={...latest.signatureChecks,[fid]:result};
    check(Buffer.byteLength(JSON.stringify(signatureChecks))<8*1024*1024,'Prüfberichte überschreiten das lokale Speicherlimit.',413);
    return {message:store.save(actor,latest,{...latest,signatureChecks},latest.files,latest.kind,latest.caseId)};
  });
}
module.exports={enabled,inspect,select,inspectFile};
