import {fileAnnotationRender} from './file-annotation-render.ts';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {templateRender} from './template-render.ts';
const hash=(v:Uint8Array)=>createHash('sha256').update(v).digest('hex');
let raw='';process.stdin.setEncoding('utf8');process.stdin.on('data',chunk=>{raw+=chunk;if(raw.length>4000000)process.exit(2);});
process.stdin.on('end',async()=>{try{
 const input=JSON.parse(raw),read=(kind:string)=>{const path=input.files[kind],expected=input.recipe[kind];if(typeof path!=='string'||!expected)throw new Error('PDF_INPUT');const bytes=readFileSync(path);if(hash(bytes)!==expected)throw new Error('PDF_RECIPE_INTEGRITY');return bytes;};
 const template=JSON.parse(read('mapping').toString()),source=input.recipe.template?read('template'):null,font=read('font');
 const result=input.recipe.layout==='file-annotations.v1'?await fileAnnotationRender(input.snapshot,source!,font):await templateRender(input.snapshot,template,source,font);process.stdout.write(JSON.stringify({pages:result.pages,bytes:Buffer.from(result.bytes).toString('base64')}));
 }catch{process.stderr.write('PDF_RENDER_FAILED');process.exitCode=1;}});
