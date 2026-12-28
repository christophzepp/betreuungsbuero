import {Pool} from 'pg';
import {open} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {privateJson} from './identity-config.ts';
import {preparePreferences,applyPreferences,type PreparedPreferences} from '@betreuungsbuero/persistence/file-preference-import';
import type {PreferenceImportPolicy} from '@betreuungsbuero/persistence/file-preference-project';
export async function preferenceImportCli(args:string[]){
 const [mode,configFile,input,policyOrExpected,output]=args;if(args.length!==5||!['prepare','apply'].includes(mode)||!args.every(x=>typeof x==='string'&&x))throw Error('PREFERENCE_IMPORT_ARGUMENTS');
 const config=await privateJson(configFile) as Record<string,unknown>;if(!config||!['127.0.0.1','::1'].includes(String(config.host))||typeof config.database!=='string'||!config.database||Object.keys(config).some(k=>!['host','port','user','password','database','ssl'].includes(k)))throw Error('PREFERENCE_IMPORT_CONFIG');
 const resultFile=await open(output,'wx',0o600),pool=new Pool({...config,max:1,connectionTimeoutMillis:5000});try{
  const result=mode==='prepare'?await preparePreferences(pool,input,await privateJson(policyOrExpected,4000000) as PreferenceImportPolicy):await applyPreferences(pool,await privateJson(input,16000000) as PreparedPreferences,policyOrExpected);await resultFile.writeFile(JSON.stringify(result,null,2)+'\n');await resultFile.sync();return mode==='prepare'?{status:'prepared',identity:result.identity}:result;
 }finally{await pool.end();await resultFile.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)try{console.log(JSON.stringify(await preferenceImportCli(process.argv.slice(2))));}catch(e){const message=e instanceof Error?e.message:'';console.error(JSON.stringify({status:'failed',code:/^PREFERENCE_IMPORT_[A-Z_]+$/.test(message)?message:'PREFERENCE_IMPORT_FAILED'}));process.exitCode=1;}
