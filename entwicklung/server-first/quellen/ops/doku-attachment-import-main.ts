import {Pool} from 'pg';
import {open} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {documentFiles} from '@betreuungsbuero/persistence/document-files';
import {applyDoku,listDoku,prepareDoku} from '../packages/persistence/doku-attachment-import.ts';
import {privateJson} from './identity-config.ts';

export async function dokuImportCli(args:string[]){
 const [mode,configFile,snapshot,sourceImport,output,root,mapping,expected]=args;
 if(!args.every(s=>typeof s==='string'&&s.length>0)||args.length!==
   (mode==='list'?5:mode==='prepare'?7:mode==='apply'?8:-1))throw Error('DOKU_IMPORT_ARGUMENTS');
 const c=await privateJson(configFile) as Record<string,unknown>;
 if(!c||typeof c.host!=='string'||!['127.0.0.1','::1'].includes(c.host)||typeof c.database!=='string'||!c.database||
   Object.keys(c).some(k=>!['host','port','user','password','database','ssl'].includes(k)))throw Error('DOKU_IMPORT_CONFIG');
 const pool=new Pool({...c,max:1,connectionTimeoutMillis:5000}),input={snapshot,sourceImport};
 const dest=await open(output,'wx',0o600);
 try{
  async function save(result:unknown){
   await dest.writeFile(JSON.stringify(result,null,2)+'\n');
   await dest.sync();
  }
  if(mode==='list'){
   const result=await listDoku(pool,input);
   await save(result);
   return {status:'listed',choices:result.choices.length,blocked:result.blocked.length};
  }
  const policy=await privateJson(mapping,4000000) as Parameters<typeof prepareDoku>[2],store=await documentFiles(root);
  if(mode==='prepare'){
   const {plan,identity}=await prepareDoku(pool,input,policy,store);
   await save({plan,identity});
   return {status:'prepared',identity,selected:plan.entries.length,blocked:plan.blocked,unselected:plan.unselected};
  }
  const result=await applyDoku(pool,input,policy,store,expected);
  await save(result);
  return result;
 }finally{await dest.close();await pool.end();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{console.log(JSON.stringify(await dokuImportCli(process.argv.slice(2))));}
 catch(e){
  const code=e instanceof Error?e.message:'';
  console.error(JSON.stringify({status:'failed',code:/^DOKU_IMPORT_[A-Z_]+$/.test(code)?code:'DOKU_IMPORT_FAILED'}));
  process.exitCode=1;
 }
}
