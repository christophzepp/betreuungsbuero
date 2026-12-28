import {inflateFixed} from './data-codec.ts';
import {deflateRawSync,constants} from 'node:zlib';
import {readFile,writeFile,readdir} from 'node:fs/promises';
import {minify} from 'vite';
import {runInNewContext} from 'node:vm';
// Lossless synchronous representations of the unchanged route manifest; emit the smaller one.
function packLzw(value:unknown){
 const input=Buffer.from(JSON.stringify(value),'utf8').toString('latin1'),dict=new Map<string,number>();let next=256,word='';const codes:number[]=[];
 for(const char of input){const joined=word+char;if(joined.length===1||dict.has(joined)){word=joined;continue;}codes.push(word.length===1?word.charCodeAt(0):dict.get(word)!);if(next>=65536)throw Error('Manifest dictionary exhausted');dict.set(joined,next++);word=char;}
 if(word)codes.push(word.length===1?word.charCodeAt(0):dict.get(word)!);const packed:number[]=[codes.length>>>24,(codes.length>>>16)&255,(codes.length>>>8)&255,codes.length&255];let current=0,bits=0;
 codes.forEach((code,i)=>{for(let bit=Math.ceil(Math.log2(257+i))-1;bit>=0;bit--){current=(current<<1)|((code>>>bit)&1);if(++bits===8){packed.push(current);current=0;bits=0;}}});if(bits)packed.push(current<<(8-bits));
 return 'window.__reactRouterManifest=JSON.parse(new TextDecoder().decode(Uint8Array.from((function(b){const d=Array.from({length:256},(_,i)=>String.fromCharCode(i));let w="",o="",p=32,n=0;for(let j=0;j<4;j++)n=n*256+b.charCodeAt(j);for(let i=0;i<n;i++){let k=0;for(let j=0;j<Math.ceil(Math.log2(257+i));j++,p++)k=k*2+((b.charCodeAt(p>>3)>>(7-(p&7)))&1);const e=d[k]??(w+w[0]);o+=e;if(w)d.push(w+e[0]);w=e;}return o})(atob('+JSON.stringify(Buffer.from(packed).toString('base64'))+')),c=>c.charCodeAt(0))));';
}
// Fixed-Huffman DEFLATE keeps synchronous startup while reducing the data payload.
// Only fixed/stored blocks are emitted; bounds and distance checks reject corruption.

export function packManifest(value:unknown){const raw=Buffer.from(JSON.stringify(value)),compressed=deflateRawSync(raw,{level:9,strategy:constants.Z_FIXED}),fixed='window.__reactRouterManifest=JSON.parse(new TextDecoder().decode(('+inflateFixed.toString().replaceAll('__name(', '((fn)=>fn)(')+')(Uint8Array.from(atob('+JSON.stringify(compressed.toString('base64'))+'),c=>c.charCodeAt(0)),'+raw.length+')));',lzw=packLzw(value);return fixed.length<lzw.length?fixed:lzw;}
export async function compactBrowserManifest(){
 const dir='build/client/assets',names=(await readdir(dir)).filter(n=>/^manifest-[\w-]+\.js$/.test(n));if(names.length!==1)throw Error('Expected one browser route manifest');const path=dir+'/'+names[0],before=await readFile(path,'utf8');if(!before.startsWith('window.__reactRouterManifest='))throw Error('Unexpected manifest representation');
 const manifest=(code:string)=>{const context={window:{__reactRouterManifest:undefined},atob,TextDecoder,Uint8Array};runInNewContext(code,context,{timeout:1000,contextCodeGeneration:{strings:false,wasm:false}});return context.window.__reactRouterManifest;};
 // Route keys duplicate each route's id. Restore them synchronously and
 // compare the entire decoded object, including property order, below.
 const original=manifest(before) as unknown as {routes:Record<string,{id:string}>};
 const entries=Object.entries(original.routes);
 let packed=packManifest(original);
 if(entries.every(([key,r])=>key===r.id)){
  const compact=packManifest({...original,routes:Object.values(original.routes)})+
   ';{const m=window.__reactRouterManifest;m.routes=Object.fromEntries(m.routes.map(r=>[r.id,r]))}';
  if(compact.length<packed.length)packed=compact;
 }
 const result=await minify(names[0],packed,{compress:true,mangle:true});if(JSON.stringify(manifest(before))!==JSON.stringify(manifest(result.code)))throw Error('Manifest changed during compression');await writeFile(path,result.code);
}
