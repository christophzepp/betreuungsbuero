import {build} from 'vite';
import {cp,readFile,writeFile,mkdir} from 'node:fs/promises';
import {artifacts,hash} from './files.ts';
import {resolve} from 'node:path';
import {tableZip} from '../../packages/pdf/table-zip.ts';

async function pack(name:string,kind:string,archive:string){
 const dir='build/'+name,out=dir+'-package';
 const files=artifacts(resolve(dir));
 const entries=await Promise.all(files.map(async f=>({name:f.path,data:await readFile(dir+'/'+f.path)})));
 const zip=tableZip(entries);
 await mkdir(out,{recursive:true});
 await writeFile(out+'/'+archive,zip);
 await writeFile(out+'/manifest.json',JSON.stringify({version:1,kind,release:false,files,zipSha256:hash(zip)},null,2)+'\n');
}
export async function buildExtension(){
 await build({configFile:false,build:{outDir:'build/extension',emptyOutDir:true,lib:{entry:'apps/extension/index.ts',formats:['es'],fileName:()=> 'index.js'},minify:true}});
 for(const name of ['manifest.json','index.html','style.css','LICENSE'])await cp('apps/extension/'+name,'build/extension/'+name);
 await pack('extension','unpacked-chromium-extension','betreuungsbuero-extension.zip');

 await build({configFile:false,build:{outDir:'build/sp-plugin',emptyOutDir:true,lib:{entry:'apps/extension/sp-plugin.ts',formats:['iife'],name:'Bueroaufgaben',fileName:()=> 'plugin.js'},minify:true}});
 await cp('apps/extension/sp-manifest.json','build/sp-plugin/manifest.json');
 await cp('apps/extension/LICENSE','build/sp-plugin/LICENSE');
 await pack('sp-plugin','super-productivity-plugin','betreuungsbuero-sp.zip');
}
