import {Pool,type PoolConfig} from 'pg';
import {readFile,stat,open,realpath,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseJson} from '@betreuungsbuero/contracts/json';
import {parseCareImportMapping} from '@betreuungsbuero/contracts/care-import';
import {prepareFileImport,applyFileImport} from './file-import.ts';
import type {FileImportPolicy} from './file-import.ts';
import {documentFiles} from './document-files.ts';
async function config(path:string,source:boolean):Promise<PoolConfig>{
 const info=await stat(path);if(!info.isFile()||process.platform!=='win32'&&(info.mode&0o077)!==0)throw new Error('FILE_IMPORT_CONFIG_PERMISSIONS');
 const c=parseJson(await readFile(path,'utf8')) as PoolConfig;
 if(!c||!['127.0.0.1','::1'].includes(c.host??'')||typeof c.database!=='string'||!c.database||source&&!/^sf_ap10_[a-z0-9_]+$/.test(c.database)||Object.keys(c).some(k=>!['host','port','user','password','database','ssl'].includes(k)))throw new Error('FILE_IMPORT_CONFIG_INVALID');
 return c;
}
export async function fileImportCli(args:string[]){
 const [mode,...rest]=args,required=['--source','--snapshot','--policy','--objects','--mapping','--file-policy','--output',...(mode==='apply'?['--target','--expect','--document-store']:[])];
 if(!['prepare','apply'].includes(mode)||rest.length!==required.length*2)throw new Error('FILE_IMPORT_ARGUMENTS');
 const options:Record<string,string>={};for(let i=0;i<rest.length;i+=2){if(!required.includes(rest[i])||options[rest[i]]||!rest[i+1])throw new Error('FILE_IMPORT_ARGUMENTS');options[rest[i]]=rest[i+1];}
 const sourceConfig=await config(options['--source'],true),targetConfig=mode==='apply'?await config(options['--target'],false):null;
 if(targetConfig&&targetConfig.database===sourceConfig.database)throw new Error('FILE_IMPORT_DISTINCT_TARGET_REQUIRED');
 // Reserve a private, new result file before any target write. Never overwrite a prior preview.
 const resultFile=await open(options['--output'],'wx',0o600),source=new Pool({...sourceConfig,max:1,connectionTimeoutMillis:5000});let target:Pool|undefined;
 try{
  const prepared=await prepareFileImport(source,{snapshot:options['--snapshot'],policy:await readFile(options['--policy'],'utf8'),objects:options['--objects'],mapping:parseCareImportMapping(parseJson(await readFile(options['--mapping'],'utf8')))},parseJson(await readFile(options['--file-policy'],'utf8')) as FileImportPolicy);
  if(mode==='prepare'){await resultFile.writeFile(JSON.stringify(prepared,null,2)+'\n');await resultFile.sync();return {status:'prepared',identity:prepared.identity,items:prepared.plan.items.length,versions:prepared.plan.versions.length};}
  target=new Pool({...targetConfig!,max:1,connectionTimeoutMillis:5000});const root=await realpath(options['--document-store']),office=join(root,'office');await mkdir(office,{recursive:true,mode:0o700});const result=await applyFileImport(target,prepared,options['--expect'],options['--objects'],{case:await documentFiles(root),office:await documentFiles(office)});await resultFile.writeFile(JSON.stringify(result)+'\n');await resultFile.sync();return result;
 }finally{await target?.end();await source.end();await resultFile.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(await realpath(resolve(process.argv[1]))).href){
 try{console.log(JSON.stringify(await fileImportCli(process.argv.slice(2))));}catch(error){const message=error instanceof Error?error.message:'';console.error(JSON.stringify({status:'failed',code:/^FILE_IMPORT_[A-Z_]+$/.test(message)?message:'FILE_IMPORT_FAILED'}));process.exitCode=1;}
}
