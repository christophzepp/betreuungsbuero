import {workingCopy} from './text-docx.ts';
import type {FileAnnotationSnapshot} from '@betreuungsbuero/contracts/file-export';
import {mkdir,lstat,readFile,open,link,unlink,realpath} from 'node:fs/promises';
import {constants} from 'node:fs';
import {join,resolve,dirname,relative,isAbsolute,sep} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {pdfCanonical,type PdfRecipe,type PdfSnapshot,type PdfManifest,type PdfTemplate} from '@betreuungsbuero/contracts/pdf-export';
import {pdfCatalog} from './catalog.ts';
export const pdfHash=(v:Uint8Array|string)=>createHash('sha256').update(v).digest('hex');
export function pdfExportStore(directory:string,renderer=fileURLToPath(new URL('../../build/pdf-renderer/renderer.cjs',import.meta.url)),kind:'templates'|'annotations'='templates'){
 const root=resolve(directory,kind==='annotations'?'file-annotations-v1':'pdf-v1'),objects=join(root,'objects'),exports=join(root,'exports');
 async function read(path:string,expected?:string,max=25000000){if(!(await lstat(path)).isFile())throw Error('PDF_STORE_INVALID');const handle=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW);try{const stat=await handle.stat();if(!stat.isFile()||stat.size>max)throw new Error('PDF_STORE_INVALID');const bytes=await handle.readFile();if(expected&&pdfHash(bytes)!==expected)throw new Error('PDF_STORE_INTEGRITY');return bytes;}finally{await handle.close();}}
 async function immutable(dir:string,name:string,bytes:Buffer){await mkdir(dir,{recursive:true,mode:0o700});const target=join(dir,name),temporary=join(dir,'.'+randomUUID());const file=await open(temporary,'wx',0o600);try{await file.writeFile(bytes);await file.sync();}finally{await file.close();}try{try{await link(temporary,target);}catch(error){if((error as NodeJS.ErrnoException).code!=='EEXIST')throw error;if(pdfHash(await read(target))!==pdfHash(bytes))throw new Error('PDF_IMMUTABLE_CONFLICT');}if(process.platform==='win32'){
  await read(target,pdfHash(bytes),bytes.length);
 }else{
  const folder=await open(dir,'r');try{await folder.sync();}finally{await folder.close();}
 }
 return target;}finally{await unlink(temporary).catch(()=>{});}}
 const put=async(bytes:Buffer,suffix='.bin')=>{const hash=pdfHash(bytes);await immutable(objects,hash+suffix,bytes);return hash;};
 const object=(hash:string,suffix='.bin')=>{if(!/^[a-f0-9]{64}$/.test(hash))throw new Error('PDF_RECIPE_INVALID');return join(objects,hash+suffix);};
 async function prepare(template:PdfTemplate):Promise<PdfRecipe>{
  const font=await read(fileURLToPath(new URL('../../assets/fonts/DejaVuSans.ttf',import.meta.url))),bundle=await read(renderer,undefined,8000000),mapping=Buffer.from(pdfCanonical(template));
  let source:string|null=null;if(template.resource){const base=await realpath(fileURLToPath(new URL('../../assets/resources',import.meta.url))),path=await realpath(join(base,template.resource.file));const child=relative(base,path);if(!child||isAbsolute(child)||child==='..'||child.startsWith('..'+sep))throw new Error('PDF_TEMPLATE_PATH');const bytes=await read(path,template.resource.sha256);if(bytes.length!==template.resource.bytes)throw new Error('PDF_TEMPLATE_SIZE');source=await put(bytes);}
  const recipe:PdfRecipe={schemaVersion:1,renderer:await put(bundle,'.cjs'),mapping:await put(mapping),font:await put(font),template:source,lock:await put(await read(fileURLToPath(new URL('../../package-lock.json',import.meta.url)))),node:process.version,layout:'pdf-layout.v1'};
  await put(Buffer.from(pdfCanonical(recipe)));return recipe;
 }
 async function render(snapshot:PdfSnapshot|FileAnnotationSnapshot,recipe:PdfRecipe,signal:AbortSignal){
  if(signal.aborted)throw new Error('PDF_ABORTED');const entry=await realpath(object(recipe.renderer,'.cjs'));await read(entry,recipe.renderer,8000000);
  const files={mapping:await realpath(object(recipe.mapping)),font:await realpath(object(recipe.font)),template:recipe.template?await realpath(object(recipe.template)):null};
  // A frozen recipe uses its stored code and assets. Node version remains explicit evidence.
  if(recipe.node!==process.version)throw new Error('PDF_NODE_VERSION_REQUIRED');
  const args=['--permission','--allow-fs-read='+entry,...Object.values(files).filter(Boolean).map(p=>'--allow-fs-read='+p),'--max-old-space-size=256',entry];
  const output=await new Promise<Buffer>((resolveResult,reject)=>{
   const child=spawn(process.execPath,args,{env:{PATH:process.env.PATH??''},stdio:['pipe','pipe','pipe'],signal});const chunks:Buffer[]=[];let size=0,settled=false;
   const fail=(error:Error)=>{if(settled)return;settled=true;clearTimeout(timer);child.kill('SIGKILL');reject(error);};const timer=setTimeout(()=>fail(new Error('PDF_TIMEOUT')),45000);
   child.on('error',fail);child.stdin.on('error',fail);child.stdout.on('data',(chunk:Buffer)=>{size+=chunk.length;if(size>34000000)fail(new Error('PDF_OUTPUT_LIMIT'));else chunks.push(chunk);});child.stderr.on('data',()=>{});
   child.on('close',code=>{if(settled)return;settled=true;clearTimeout(timer);if(code!==0)reject(new Error('PDF_RENDER_FAILED'));else resolveResult(Buffer.concat(chunks));});child.stdin.end(pdfCanonical({snapshot,recipe,files}));
  });
  const parsed=JSON.parse(output.toString()),bytes=Buffer.from(parsed.bytes,'base64');if(bytes.length>25000000||bytes.subarray(0,5).toString()!=='%PDF-'||!Number.isInteger(parsed.pages)||parsed.pages<1||parsed.pages>200)throw new Error('PDF_OUTPUT_INVALID');return {bytes,pages:parsed.pages};
 }
 async function save(snapshot:PdfSnapshot|FileAnnotationSnapshot,recipe:PdfRecipe,result:{bytes:Buffer;pages:number}):Promise<PdfManifest>{
  if(!/^[a-f0-9-]{36}$/.test(snapshot.exportId))throw new Error('PDF_ID_INVALID');const manifest:PdfManifest={schemaVersion:1,sha256:pdfHash(result.bytes),bytes:result.bytes.length,pages:result.pages,snapshotHash:pdfHash(pdfCanonical(snapshot)),recipeHash:pdfHash(pdfCanonical(recipe)),recipe,createdAt:snapshot.capturedAt};
  const dir=join(exports,snapshot.exportId);await immutable(dir,'snapshot.json',Buffer.from(pdfCanonical(snapshot)));await immutable(dir,'manifest.json',Buffer.from(pdfCanonical(manifest)));await immutable(dir,'output.pdf',result.bytes);return manifest;
 }
 return {catalog:pdfCatalog,prepare,docx(snapshot:PdfSnapshot,manifest:PdfManifest){
  if(pdfHash(pdfCanonical(snapshot))!==manifest.snapshotHash)throw Error('PDF_STORE_INTEGRITY');
  return workingCopy(snapshot.payload);
 },async prepareAnnotations(source:Buffer):Promise<PdfRecipe>{if(source.length>25000000)throw Error('PDF_INPUT_LIMIT');const recipe=await prepare({id:'file_annotations',reportId:'',title:'Kopie mit Anmerkungen',version:'1',mode:'text',resource:null,provenance:{},fields:[]});return {...recipe,layout:'file-annotations.v1',template:await put(source)};},render,save,async replay(id:string,signal:AbortSignal){if(!/^[a-f0-9-]{36}$/.test(id))throw new Error('PDF_ID_INVALID');const dir=join(exports,id),manifest=JSON.parse((await read(join(dir,'manifest.json'))).toString()) as PdfManifest,snapshotBytes=await read(join(dir,'snapshot.json'),manifest.snapshotHash),snapshot=JSON.parse(snapshotBytes.toString()) as PdfSnapshot;if(snapshot.exportId!==id||pdfHash(pdfCanonical(manifest.recipe))!==manifest.recipeHash)throw new Error('PDF_STORE_INTEGRITY');await read(object(manifest.recipe.lock),manifest.recipe.lock);const result=await render(snapshot,manifest.recipe,signal);if(pdfHash(result.bytes)!==manifest.sha256||result.bytes.length!==manifest.bytes||result.pages!==manifest.pages)throw new Error('PDF_REPLAY_MISMATCH');return {exportId:id,sha256:manifest.sha256,bytes:manifest.bytes,pages:manifest.pages,identical:true,node:process.version};},async open(id:string,manifest:PdfManifest){if(!/^[a-f0-9-]{36}$/.test(id))throw new Error('PDF_ID_INVALID');const dir=join(exports,id),bytes=await read(join(dir,'output.pdf'),manifest.sha256);if(bytes.length!==manifest.bytes||pdfHash(await read(join(dir,'manifest.json')))!==pdfHash(pdfCanonical(manifest))||pdfHash(await read(join(dir,'snapshot.json')))!==manifest.snapshotHash)throw new Error('PDF_STORE_INTEGRITY');return bytes;},root};
}

export const fileAnnotationStore=(directory:string,renderer?:string)=>pdfExportStore(directory,renderer,'annotations');
