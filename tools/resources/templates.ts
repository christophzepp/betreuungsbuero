import {annualOverlay} from './annual-overlay.ts';
import {suggestionOverlay} from './suggestion-overlay.ts';
import {closingOverlay} from './closing-overlay.ts';
import {extensionOverlay} from './extension-overlay.ts';
import {funeralOverlay} from './funeral-overlay.ts';
import {deathOverlay} from './death-overlay.ts';
import {initialOverlay} from './initial-overlay.ts';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const source='assets/legacy-source/615f443664e23b6e9d0fdd386c75f3a7228c991f8e77f7d0979383dd109cf033/blocks/0270-cfdcee6940c827430b3ecdf8db4d2a5f3826da8e1fcf2e6fa9efa6048af16fd3.js';
export function templateData(root:string){
 const bytes=readFileSync(resolve(root,source));if(createHash('sha256').update(bytes).digest('hex')!=='cfdcee6940c827430b3ecdf8db4d2a5f3826da8e1fcf2e6fa9efa6048af16fd3')throw new Error('TEMPLATE_SOURCE_CHANGED');
 const literal=bytes.toString('utf8').split('\n').find(l=>l.startsWith('const V159='))!;
 const legacy=JSON.parse(literal.slice('const V159='.length,-1));
 const index=JSON.parse(readFileSync(resolve(root,'assets/resources/index.json'),'utf8'));
 const actual=JSON.parse(execFileSync(process.execPath,['--import','tsx',fileURLToPath(new URL('./template-fields.ts',import.meta.url)),root],{encoding:'utf8',maxBuffer:4000000}));
 const templates=index.resources.filter((r:any)=>r.kind==='template'&&r.mime==='application/pdf'&&r.bytes>0).map((r:any)=>{
  const entry=Object.entries(legacy.pdfTemplates).find(([,v]:any)=>v.elementId===r.id) as [string,any]|undefined,reportId=entry?.[0]??r.id,meta=entry?.[1];
  const catalog=legacy.catalog.find((c:any)=>c.id===reportId);
  return {id:r.id,reportId,title:r.label,version:meta?.version??'Originalbestand AP05',mode:reportId==='asset_inventory'?'asset':meta?.mode==='auto-acro'?'acro':'appendix',resource:{sha256:r.sha256,file:r.file,bytes:r.bytes},provenance:{source:r.source,license:r.license,catalog:catalog??null,mappingSource:source,mappingVersion:meta?.mappingVersion??1,originalMode:meta?.mode??'original'},fields:(legacy.pdfFields[reportId]??[]).map((f:any)=>{const real=actual[r.id].find((a:any)=>a.name===f.name);return {...f,type:real?.type==='text'?f.type:real?.type??f.type,options:real?.options??f.options??[],mappingTarget:real?'acro':'appendix'};}),...(reportId==='asset_inventory'?{coordinates:legacy.assetCoordinates}:{})};
 });
 for(const [id,letter] of Object.entries(legacy.letterTemplates) as [string,any][]){const c=legacy.catalog.find((c:any)=>c.id===id);templates.push({id,reportId:id,title:c?.title??id,version:c?.templateDate??'Originalbestand AP05',mode:'text',resource:null,provenance:{mappingSource:source,catalog:c,sourceFile:letter.fileName},fields:[{id:'body',name:'body',label:'Dokumenttext',type:'textarea'}],defaults:{body:letter.salutation+'\n\n'+letter.body}});}
 templates.push({id:'free_document',reportId:'free_document',title:'Freidokument',version:'1',mode:'text',resource:null,provenance:{source:'AP20 native text renderer'},fields:[{id:'body',name:'body',label:'Dokumenttext',type:'textarea'}]});
 templates.push(initialOverlay(root,templates.find((t:any)=>t.reportId==='initial') as any) as any);
 templates.push(deathOverlay(root,templates.find((t:any)=>t.reportId==='death_notice_court') as any) as any);
 templates.push(funeralOverlay(root,templates.find((t:any)=>t.reportId==='funeral_directive') as any) as any);
 templates.push(extensionOverlay(root,templates.find((t:any)=>t.reportId==='care_extension') as any) as any);
 templates.push(closingOverlay(root,templates.find((t:any)=>t.reportId==='closing') as any) as any);
 templates.push(suggestionOverlay(root,templates.find((t:any)=>t.reportId==='care_suggestion') as any) as any);
 for(const id of ['annual_assets','annual_noassets'])templates.push(annualOverlay(root,templates.find((t:any)=>t.reportId===id) as any) as any);
 return JSON.stringify({schemaVersion:1,templates})+'\n';
}
export function verifyTemplateData(root:string){const path='assets/templates/catalog.v1.json',expected=templateData(root);if(readFileSync(resolve(root,path),'utf8')!==expected)throw new Error('TEMPLATE_CATALOG_MISMATCH');return {path,sha256:createHash('sha256').update(expected).digest('hex')};}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){if(process.argv.includes('--write')){mkdirSync('assets/templates',{recursive:true});writeFileSync('assets/templates/catalog.v1.json',templateData(process.cwd()));}else console.log(verifyTemplateData(process.cwd()));}
