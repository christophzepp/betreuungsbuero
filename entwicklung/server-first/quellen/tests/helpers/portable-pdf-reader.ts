import {createHash} from 'node:crypto';
import {lstat,readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {compileFunction} from 'node:vm';

// AP05 PDF.js 3.11.174. Keep document bytes out of the loader. Never run a
// changed library, even if the local index was changed along with its file.
const resources=[
 ['pdf.worker.min.js',1087212,'feabdf309770ed24bba31a5467836cdc8cf639c705af27d52b585b041bb8527b'],
 ['pdf.min.js',320004,'5b5799e6f8c680663207ac5b42ee14eed2a406fa7af48f50c154f0c0b1566946']
] as const;
type PdfItem={str?:string;transform?:number[];width?:number;height?:number};
type PdfPage={getTextContent():Promise<{items:PdfItem[]}>;cleanup():void};
type PdfDocument={numPages:number;getPage(i:number):Promise<PdfPage>};
type Reader={getDocument(input:object):{promise:Promise<PdfDocument>;destroy():Promise<void>}};
let cached:Reader|undefined;

async function verifiedReader(){
 const root=resolve('assets/resources');
 const index=JSON.parse(await readFile(resolve(root,'index.json'),'utf8'));
 const files:Buffer[]=[];
 for(const [name,size,hash] of resources){
  const entries=index.resources.filter((r:{id:string})=>r.id==='ocr:'+name);
  if(!entries.length)throw Error('Missing PDF reader');
  const item=entries[0];
  if(entries.length!==1||item.bytes!==size||item.sha256!==hash||typeof item.file!=='string'||
    !/^objects\/[a-f0-9]{64}\/pdf(?:\.worker)?\.min\.js$/.test(item.file)||!item.file.endsWith('/'+name))throw Error('Changed PDF reader');
  const file=resolve(root,item.file),stat=await lstat(file);
  if(!stat.isFile()||stat.size!==size)throw Error('Changed PDF reader');
  const bytes=await readFile(file);
  if(createHash('sha256').update(bytes).digest('hex')!==hash)throw Error('Changed PDF reader');
  if(!cached)files.push(bytes);
 }
 if(cached)return cached;
 // Synchronous publication after both checks. The UMD bundles share only
 // their own namespace, never the process globals or a disposable require path.
 // compileFunction is a loader for the pinned code, not a security sandbox.
 const scope=Object.create(null),load=createRequire(import.meta.url);
 for(const [i,bytes] of files.entries()){
  const mod={exports:{}};
  const run=compileFunction(bytes.toString('utf8'),['globalThis','module','exports','require'],{filename:resources[i][0]});
  run(scope,mod,mod.exports,load);
 }
 if(!scope.pdfjsWorker?.WorkerMessageHandler||typeof scope.pdfjsLib?.getDocument!=='function')throw Error('Missing PDF reader');
 const reader:Reader=scope.pdfjsLib;
 cached=reader;
 return reader;
}

export async function portablePdfItems(bytes:Uint8Array){
 const reader=await verifiedReader();
 const task=reader.getDocument({data:new Uint8Array(bytes),isEvalSupported:false,useSystemFonts:false,disableFontFace:true});
 try{
  const doc=await task.promise,pages:{str:string;x:number;y:number;width:number;height:number}[][]=[];
  for(let i=1;i<=doc.numPages;i++){
   const page=await doc.getPage(i);
   try{
    const content=await page.getTextContent();
    pages.push(content.items.map(item=>({str:item.str??'',x:item.transform?.[4]??0,y:item.transform?.[5]??0,width:item.width??0,height:item.height??0})));
   }finally{page.cleanup();}
  }
  return pages;
 }finally{await task.destroy();}
}

export async function portablePdfText(bytes:Uint8Array){return (await portablePdfItems(bytes)).map(items=>items.map(item=>item.str).join(' '));}
