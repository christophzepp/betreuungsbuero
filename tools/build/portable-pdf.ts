import {build} from 'vite';import {readFile,writeFile,rm,cp} from 'node:fs/promises';import {hash,artifacts} from './files.ts';import {resolve} from 'node:path';
export async function buildPortablePdf(){
 await build({configFile:false,define:{'process.env.NODE_ENV':JSON.stringify('production')},build:{outDir:'build/portable-pdf',emptyOutDir:true,lib:{entry:'apps/portable/pdf-runtime.ts',name:'BbPortablePdf',formats:['iife'],fileName:()=> 'renderer.js'},minify:true}});
 const script=await readFile('build/portable-pdf/renderer.js'),font=await readFile('assets/fonts/DejaVuSans.ttf');
 if(script.length>2*1024*1024||font.length>1048576)throw Error('Portable PDF resource size exceeded');
 const header=Buffer.alloc(16);header.write('BBPDF1\0\0');header.writeUInt32BE(script.length,8);header.writeUInt32BE(font.length,12);const bytes=Buffer.concat([header,script,font]);
 await writeFile('build/portable-pdf/pdf-erweiterung.bbpdf',bytes);await rm('build/portable-pdf/renderer.js');
 await cp('assets/fonts/LICENSE','build/portable-pdf/LICENSE-fonts.txt');await cp('node_modules/pdf-lib/LICENSE.md','build/portable-pdf/LICENSE-pdf-lib.txt');
 const proof={format:1,kind:'pinned-portable-pdf-runtime-and-font',sha256:hash(bytes),bytes:bytes.length,runtimeSha256:hash(script),runtimeBytes:script.length,fontSha256:hash(font),fontBytes:font.length,renderer:'pdf-lib@1.17.1; @pdf-lib/fontkit@1.1.1',release:false,licensingUnresolved:['Exact full copyright/license notice for @pdf-lib/fontkit 1.1.1 remains unresolved in AP05. No production-release claim.'],files:artifacts(resolve('build/portable-pdf'))};
 await writeFile('build/portable-pdf/manifest.json',JSON.stringify(proof,null,2)+'\n');return proof;
}
