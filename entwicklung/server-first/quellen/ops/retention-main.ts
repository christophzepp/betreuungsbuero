import {privateJson} from './identity-config.ts';
import {masterKeyFile} from '@betreuungsbuero/persistence/identity-crypto';
import {planRetention,applyRetention,type RetentionPolicy,type SignedRetentionPlan} from './backup/retention.ts';
import {privateWrite} from './backup/files.ts';
const [action,path,approval]=process.argv.slice(2);
try{
 if(!path||!['plan','apply'].includes(action??''))throw Error('BACKUP_RETENTION_ARGUMENTS');
 const config=await privateJson(path) as Record<string,unknown>;
 const text=(name:string)=>{if(typeof config[name]!=='string'||!config[name])throw Error('BACKUP_RETENTION_CONFIG');return config[name];};
 if(!config.policy)throw Error('BACKUP_RETENTION_POLICY');
 const key=await masterKeyFile(text('masterKeyFile'));
 try{if(action==='plan'){const result=await planRetention(text('vault'),key,config.policy as RetentionPolicy);await privateWrite(text('planFile'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({planned:true,keep:result.plan.keep.length,remove:result.plan.remove.length,offlineReviewRequired:result.plan.offlineReviewRequired,fileHolds:result.plan.fileHolds.length,approval:result.plan.offlineReviewRequired?null:result.authentication}));}
  else console.log(JSON.stringify(await applyRetention(text('vault'),key,await privateJson(text('planFile'),32*1024*1024) as SignedRetentionPlan,approval??'',Date.now(),config.policy as RetentionPolicy)));
 }finally{key.fill(0);}
}catch(error){console.error(error instanceof Error&&/^BACKUP_[A-Z_]+$/.test(error.message)?error.message:'BACKUP_RETENTION_FAILED');process.exitCode=1;}
