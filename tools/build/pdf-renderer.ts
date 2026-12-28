import {build} from 'vite';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
export async function buildPdfRenderer(){await build({configFile:false,logLevel:'warn',build:{outDir:'build/pdf-page-count',emptyOutDir:true,minify:false,target:'node22',lib:{entry:'packages/pdf/page-count-worker.ts',formats:['cjs'],fileName:()=> 'worker.cjs'}}});await build({configFile:false,logLevel:'warn',build:{outDir:'build/pdf-renderer',emptyOutDir:true,minify:false,target:'node22',lib:{entry:'packages/pdf/template-worker.ts',formats:['cjs'],fileName:()=> 'renderer.cjs'},rollupOptions:{external:['node:fs','node:crypto']}}});}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await buildPdfRenderer();
