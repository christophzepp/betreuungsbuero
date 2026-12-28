import {inspect} from './restore/comparison.ts';
import {privateJson} from './identity-config.ts';
import {masterKeyFile} from '@betreuungsbuero/persistence/identity-crypto';
import {backup} from './backup/snapshot.ts';
import {inspectDocuments} from './backup/document-preview.ts';
import {restore,verifyBackup} from './restore/restore.ts';
import {realpath} from 'node:fs/promises';
import type {PoolConfig} from 'pg';
import {containsPath} from './backup/files.ts';
import {privateWrite} from './backup/files.ts';
import {sealBackup,verifySealed,unsealBackup} from './backup/sealed.ts';
import {sealRecoveryKey,openRecoveryKey} from './backup/key-recovery.ts';
const [action,path]=process.argv.slice(2);
try{
 if(!path||!['create','verify','restore','seal','verify-sealed','unseal','key-export','key-recover','inspect-documents','compare','compare-sealed'].includes(action??''))throw Error('BACKUP_ARGUMENTS');
 const config=await privateJson(path) as Record<string,unknown>;
 const text=(name:string)=>{const value=config[name];if(typeof value!=='string'||!value)throw Error('BACKUP_CONFIG_INVALID');return value;};
 if(action==='compare'||action==='compare-sealed'){
  if(process.argv.length!==4||Object.keys(config).some(k=>!['archive','latest','masterKeyFile'].includes(k)))throw Error('BACKUP_ARGUMENTS');
  const report=await inspect(text('archive'),text('latest'),text('masterKeyFile'),action==='compare-sealed');
  console.log(JSON.stringify(report));
  if(report.status==='reconciliation-required')process.exitCode=2;
 }else if(action==='inspect-documents'){
  if(process.argv.length!==4)throw Error('BACKUP_ARGUMENTS');
  console.log(JSON.stringify(await inspectDocuments(config.database as PoolConfig,text('documents'))));
 }else if(action==='key-recover'){
  const recovery=await privateJson(text('recoveryFile')),master=await openRecoveryKey(recovery,text('recoveryPassphrase'));
  try{await privateWrite(text('destination'),master.toString('hex')+'\n');console.log(JSON.stringify({recovered:true,activated:false}));}finally{master.fill(0);}
 }else{
 const masterPath=await realpath(text('masterKeyFile')),key=await masterKeyFile(masterPath);
 try{
 const database=config.database as PoolConfig;
 if(['create','restore'].includes(action)&&(!database||typeof database!=='object'||Array.isArray(database)))throw Error('BACKUP_CONFIG_INVALID');
 if(action==='create')for(const name of ['documents','artifacts','runtime']){const root=await realpath(text(name));if(containsPath(root,masterPath))throw Error('BACKUP_KEY_MUST_BE_SEPARATE');}
 if(action==='key-export'){await privateWrite(text('destination'),JSON.stringify(await sealRecoveryKey(key,text('recoveryPassphrase')),null,2)+'\n');console.log(JSON.stringify({recoveryCreated:true}));}
 else{
 const result=action==='seal'?await sealBackup(text('archive'),text('destination'),key):action==='verify-sealed'?await verifySealed(text('archive'),key):action==='unseal'?await unsealBackup(text('archive'),text('destination'),key):action==='verify'?await verifyBackup(text('archive'),key):action==='create'?await backup({key,database,pgBin:text('pgBin'),destination:text('destination'),documents:text('documents'),artifacts:text('artifacts'),runtime:text('runtime'),buildManifest:text('buildManifest')}):await restore({key,database,pgBin:text('pgBin'),archive:text('archive'),destination:text('destination')});
 console.log(JSON.stringify(action==='verify'?{verified:true,backupId:'id' in result?result.id:null}:action==='create'?{created:true,backupId:'id' in result?result.id:null}:result));
 }
 }finally{key.fill(0);}
 }
}catch(error){const code=error instanceof Error&&/^(BACKUP|RESTORE)_[A-Z_]+$/.test(error.message)?error.message:'BACKUP_OPERATION_FAILED';console.error(code);process.exitCode=1;}
