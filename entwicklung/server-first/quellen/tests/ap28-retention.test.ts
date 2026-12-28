import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,rm,readFile,writeFile,realpath,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes,randomUUID} from 'node:crypto';
import {syntheticArchive} from './helpers/sealed-backup.ts';
import {authenticate} from '../ops/backup/files.ts';
import {sealBackup} from '../ops/backup/sealed.ts';
import {planRetention,applyRetention} from '../ops/backup/retention.ts';
test('AP28 retention requires exact approval, preserves independent recovery points and rejects stale or damaged inventories',async t=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'ap28-retention-')));t.after(()=>rm(root,{recursive:true,force:true}));const key=randomBytes(32),{archive,manifest}=await syntheticArchive(root,key),vault=join(root,'vault');await mkdir(vault);
 const now=Date.now(),ids:string[]=[];
 for(let i=0;i<4;i++){const m={...manifest,id:randomUUID(),createdAt:new Date(now-(40-i)*86400000).toISOString()},body=JSON.stringify(m);ids.push(m.id);await writeFile(join(archive,'manifest.json'),body);await writeFile(join(archive,'manifest.hmac'),authenticate(body,key)+'\n');await sealBackup(archive,join(vault,'copy-'+i),key);}
 const rules={minimumCopies:2,minimumAgeDays:30,protectedBackupIds:[ids[0]],offlineBackupIds:[]},signed=await planRetention(vault,key,rules,now);
 assert.deepEqual(signed.plan.remove,['copy-1']);assert.deepEqual(signed.plan.keep,['copy-0','copy-2','copy-3']);
 await assert.rejects(applyRetention(vault,key,signed,signed.authentication,now),/CURRENT_POLICY_REQUIRED/);
 await assert.rejects(applyRetention(vault,key,signed,'wrong',now),/APPROVAL/);
 await assert.rejects(applyRetention(vault,key,{...signed,plan:{...signed.plan,remove:['copy-3']}},signed.authentication,now),/AUTHENTICATION_FAILED/);
 await assert.rejects(applyRetention(vault,key,signed,signed.authentication,now+3600001),/PLAN_EXPIRED/);
 const file=join(vault,'copy-3','00000000.enc'),bytes=await readFile(file);await writeFile(file,'broken');await assert.rejects(applyRetention(vault,key,signed,signed.authentication,now,rules));assert.equal((await readdir(vault)).length,4);await writeFile(file,bytes);
 await sealBackup(archive,join(vault,'additional-copy'),key);await assert.rejects(applyRetention(vault,key,signed,signed.authentication,now,rules),/CHANGED/);
 const refreshed=await planRetention(vault,key,rules,now);assert.deepEqual(refreshed.plan.remove,['copy-1']);const applied=await applyRetention(vault,key,refreshed,refreshed.authentication,now,rules);assert.deepEqual(applied.removed,['copy-1']);
 assert.equal((await readdir(vault)).includes('copy-0'),true);await assert.rejects(planRetention(vault,key,{...rules,minimumCopies:1},now),/POLICY/);
 await mkdir(join(vault,'.maintenance-lock'));await assert.rejects(planRetention(vault,key,rules,now),/BUSY/);
});
