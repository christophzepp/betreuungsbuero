'use strict';
const {Worker, isMainThread, parentPort, workerData}=require('node:worker_threads');

// Klassisches TIFF 6, beide Byte-Reihenfolgen, keine Dekompression von Bilddaten.
function tiff(file) {
  const b=file.bytes;
  if(!/\.tiff?$/i.test(file.name)||b.length<14)return false;
  const order=b.toString('latin1',0,2);
  if(!['II','MM'].includes(order))return false;
  const u16=i=>order==='II'?b.readUInt16LE(i):b.readUInt16BE(i);
  const u32=i=>order==='II'?b.readUInt32LE(i):b.readUInt32BE(i);
  if(u16(2)!==42)return false;
  const seen=new Set();
  let pos=u32(4), budget=1_000_000;
  while(pos) {
    if(pos<8||pos%2||pos+2>b.length||seen.has(pos)||seen.size>=10000)return false;
    seen.add(pos);
    const count=u16(pos);
    if(!count || pos+6+count*12>b.length || (budget-=count)<0)return false;
    const tags=new Map();
    for(let i=pos+2;i<pos+2+count*12;i+=12) {
      const tag=u16(i);
      if(![256,257,273,279,324,325].includes(tag))continue;
      const type=u16(i+2),n=u32(i+4), width=type===3?2:4;
      if(![3,4].includes(type)||tags.has(tag)||!n||(budget-=n)<0)return false;
      const base=n*width<=4?i+8:u32(i+8);
      if(base+n*width>b.length)return false;
      tags.set(tag,Array.from({length:n},(_,j)=>width===2?u16(base+j*2):u32(base+j*4)));
    }
    const offset=tags.has(273)?273:324;
    const starts=tags.get(offset),sizes=tags.get(offset===273?279:325);
    if(!tags.get(256)?.[0]||!tags.get(257)?.[0]||!starts||starts.length!==sizes?.length||
      starts.some((at,i)=>at<8||!sizes[i]||at+sizes[i]>b.length))return false;
    pos=u32(pos+2+count*12);
  }
  return seen.size>0;
}

// Nur Strukturprüfung. Signaturstatus und druckgetreue Wiedergabe erfordern
// eine eigene Prüfung. Fremde Dokumente werden niemals ausgeführt oder verändert.
async function inspectPdf(bytes) {
  const {PDFDocument,PDFDict,PDFStream,PDFName,PDFArray}=require('@cantoo/pdf-lib');
  if(!/^%PDF-(1\.[0-7]|2\.0)(?:\s|%)/.test(bytes.toString('latin1',0,12)) ||
     !bytes.subarray(-2048).includes('%%EOF'))return {state:'invalid'};
  const doc=await PDFDocument.load(bytes,{updateMetadata:false,throwOnInvalidObject:true});
  if(doc.isEncrypted||!doc.getPageCount())return {state:'invalid'};
  for(const page of doc.getPages()){
    const {width,height}=page.getSize();
    if(!(Number.isFinite(width)&&Number.isFinite(height)&&width>0&&height>0))return {state:'invalid'};
  }
  const seen=new Set();
  let unsafe=false,signature=false,rangeInvalid=false,rangeEnd=0;
  // ByteRange ist eine unbestätigte Angabe aus dem PDF. Sie kann auf spätere
  // Änderungen hinweisen, aber keine wirksame Signatur oder Identität beweisen.
  function observeSignature(dict) {
    signature=true;
    const range=dict.get(PDFName.of('ByteRange'));
    if(!(range instanceof PDFArray)||range.size()!==4){rangeInvalid=true;return;}
    const parts=range.asArray().map(p=>p?.asNumber?.());
    const [start,a,b,c]=parts;
    if(!parts.every(Number.isSafeInteger)||start!==0||a<=0||b<=a||c<=0||b+c>bytes.length) {
      rangeInvalid=true;return;
    }
    rangeEnd=Math.max(rangeEnd,b+c);
  }
  const blocked=new Set(['JS','JavaScript','Launch','EmbeddedFiles','EmbeddedFile','RichMedia','FileAttachment',
    'GoToE','XFA','Sound','Movie','Rendition','ImportData','SubmitForm','3D']);
  function visit(o) {
    if(!o || seen.has(o))return;
    if(o instanceof PDFName){if(blocked.has(o.decodeText()))unsafe=true;return;}
    seen.add(o);
    if(o instanceof PDFStream)return visit(o.dict);
    if(o instanceof PDFArray)return o.asArray().forEach(visit);
    if(o instanceof PDFDict) {
      if(o.has(PDFName.of('ByteRange')) && o.has(PDFName.of('Contents')))observeSignature(o);
      for(const [k,v] of o.entries()){visit(k);visit(v);}
    }
  }
  for(const [,o] of doc.context.enumerateIndirectObjects())visit(o);
  return {state:unsafe?'active':'structure',pages:doc.getPageCount(),signature,
    ...(signature&&{signatureRange:rangeInvalid?'invalid':rangeEnd<bytes.length?'trailing':'end'})};
}
if(!isMainThread&&workerData?.eboPdf) {
  parentPort.on('message',async data=>{
    try{parentPort.postMessage(await inspectPdf(Buffer.from(data)));}
    catch{parentPort.postMessage({state:'invalid'});}
  });
}

let workers=0;
async function inspectFiles(files,read) {
  const result=[];
  let worker;
  try {
    for(const f of files) {
      const file=read(f);
      if(/\.tiff?$/i.test(f.name)){
        result.push({state:tiff(file)?'structure':'invalid'});continue;
      }
      if(!/\.pdf$/i.test(f.name)){result.push({state:'other'});continue;}
      if(!worker) {
        if(workers>=2)throw new Error('busy');
        worker=new Worker(__filename,{workerData:{eboPdf:true},env:{},stdout:true,stderr:true,
          resourceLimits:{maxOldGenerationSizeMb:256,stackSizeMb:4}});
        workers++;
        worker.stdout.resume();worker.stderr.resume();
      }
      const checked=await new Promise((resolve,reject)=>{
        const timeout=setTimeout(fail,15000);
        function done() {
          clearTimeout(timeout);
          worker.off('message',ok);worker.off('error',fail);worker.off('exit',fail);
        }
        function ok(value){done();resolve(value);}
        function fail(){done();reject(new Error('format'));}
        worker.once('message',ok);worker.once('error',fail);worker.once('exit',fail);
        const copy=Uint8Array.from(file.bytes);
        worker.postMessage(copy.buffer,[copy.buffer]);
      });
      result.push(checked);
    }
    return result;
  } finally {
    if(worker){await worker.terminate();workers--;}
  }
}
module.exports={tiff,inspectFiles};
