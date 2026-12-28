import {buildPortablePdf} from './portable-pdf.ts';
import {build} from 'vite';
import {readFile,writeFile,rm} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {artifacts,hash} from './files.ts';
export async function buildPortable() {
  const pdf=await buildPortablePdf();
  await build({configFile:false,define:{'process.env.NODE_ENV':JSON.stringify('production'),'__PORTABLE_PDF_SHA__':JSON.stringify(pdf.sha256)},build:{outDir:'build/portable',emptyOutDir:true,
    lib:{entry:'apps/portable/main.ts',name:'PortableWork',formats:['iife'],fileName:()=> 'portable.js'},minify:true}});
  const script=(await readFile('build/portable/portable.js','utf8')).replace(/<\/script/gi,'<\\/script'),style=await readFile('apps/portable/style.css','utf8');
  const digest=(text:string)=>createHash('sha256').update(text).digest('base64');
  const csp=`default-src 'none'; script-src 'sha256-${digest(script)}' blob:; style-src 'sha256-${digest(style)}'; connect-src 'none'; img-src blob:; media-src blob:; object-src 'none'; base-uri 'none'; form-action 'none'`;
  const template=await readFile('apps/portable/index.html','utf8');
  const html=template.replace('__CSP__',()=>csp).replace('__STYLE__',()=>style).replace('__SCRIPT__',()=>script);
  await writeFile('build/portable/app.html',html);await rm('build/portable/portable.js');
  await writeFile('build/portable/manifest.json',JSON.stringify({format:1,programVersion:'0.8.0-dev.1',kind:'portable-encrypted-note-documentation',release:false,
    dataIncluded:false,settingsIncluded:false,optionalSettingsFormat:2,networkAccess:false,pdfResource:{sha256:pdf.sha256,bytes:pdf.bytes,file:'pdf-erweiterung.bbpdf'},files:artifacts(resolve('build/portable')),htmlSha256:hash(html),
    inputFormats:{transport:[1,2],envelope:[1,2],work:[1,2],formDraft:[3,4,5],pdfWork:[1,2],pdfDraft:[3,4,5]},
    limits:['form-edit-requires-active-lease','no-automatic-server-transfer','no-independent-device-acceptance']},null,2)+'\n');
}
