import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';import {createRequire} from 'node:module';import {createHash} from 'node:crypto';
// Independent parser: use the pinned PDF.js bytes already retained in AP05,
// copied as CommonJS only inside a disposable test directory.
export async function portablePdfItems(bytes:Uint8Array){
 const folder=await mkdtemp(join(tmpdir(),'bb-pdf-text-'));
 try{const index=JSON.parse(await readFile('assets/resources/index.json','utf8'));
  for(const [id,name] of [['ocr:pdf.min.js','pdf.cjs'],['ocr:pdf.worker.min.js','worker.cjs']]){const item=index.resources.find((r:{id:string})=>r.id===id);if(!item)throw Error('Missing PDF reader');const content=await readFile(resolve('assets/resources',item.file));if(createHash('sha256').update(content).digest('hex')!==item.sha256)throw Error('Changed PDF reader');await writeFile(join(folder,name),content);}
  const require=createRequire(import.meta.url),reader=require(join(folder,'pdf.cjs'));reader.GlobalWorkerOptions.workerSrc=join(folder,'worker.cjs');
  const task=reader.getDocument({data:new Uint8Array(bytes),isEvalSupported:false,useSystemFonts:false,disableFontFace:true}),doc=await task.promise;try{const pages:{str:string;x:number;y:number;width:number;height:number}[][]=[];for(let i=1;i<=doc.numPages;i++){const page=await doc.getPage(i),content=await page.getTextContent();pages.push(content.items.map((item:{str?:string;transform?:number[];width?:number;height?:number})=>({str:item.str??'',x:item.transform?.[4]??0,y:item.transform?.[5]??0,width:item.width??0,height:item.height??0})));page.cleanup();}return pages;}finally{await doc.destroy();}
 }finally{await rm(folder,{recursive:true,force:true});}
}

export async function portablePdfText(bytes:Uint8Array){return (await portablePdfItems(bytes)).map(items=>items.map(item=>item.str).join(' '));}
