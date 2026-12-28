import {test,type TestContext} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,rm,readdir,realpath,writeFile,readFile,symlink} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes,randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {syntheticArchive} from './helpers/sealed-backup.ts';
import {authenticate,proof,type FileProof} from '../ops/backup/files.ts';
import {sealBackup} from '../ops/backup/sealed.ts';
import {planRetention,applyRetention} from '../ops/backup/retention.ts';

const rules={minimumCopies:2,minimumAgeDays:14,protectedBackupIds:[],offlineBackupIds:[]};
async function setup(t:TestContext){
 const root=await realpath(await mkdtemp(join(tmpdir(),'ap28-holds-')));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const vault=join(root,'vault'),key=randomBytes(32),now=Date.now();
 await mkdir(vault);
 const {archive,manifest}=await syntheticArchive(root,key);
 const name='documents/objects/'+randomUUID()+'.blob';
 await mkdir(join(archive,'documents','objects'),{recursive:true});
 async function copy(day:number,label:string,options:{document?:string;linked?:boolean;office?:string;id?:string;brokenReference?:boolean}={}){
  const files=[...manifest.files],references:FileProof[]=[];
  if(options.document){
   await writeFile(join(archive,name),options.document);
   const item=await proof(join(archive,name),name);
   files.push(item);
   if(options.linked)references.push(item);
  }else await rm(join(archive,name),{force:true});
  if(options.brokenReference)references.push({path:name,bytes:5,sha256:'f'.repeat(64)});
  const id=options.id??randomUUID(),tables=structuredClone(manifest.tables);
  if(options.office)tables[0].sha256=options.office;
  const body=JSON.stringify({...manifest,id,createdAt:new Date(now-day*86400000).toISOString(),
    files:files.sort((a,b)=>a.path<b.path?-1:1),references,tables});
  await writeFile(join(archive,'manifest.json'),body);
  await writeFile(join(archive,'manifest.hmac'),authenticate(body,key)+'\n');
  await sealBackup(archive,join(vault,label),key);
  return id;
 }
 return {root,vault,copy,now,key,name};
}
test('AP28: unresolved offline work and unknown or changed holds stop rotation',async t=>{
 const {vault,key,now,copy}=await setup(t);
 const id=await copy(40,'old');await copy(20,'recent');await copy(10,'new');
 const unknown=await planRetention(vault,key,{...rules,offlineBackupIds:undefined},now);
 assert.equal(unknown.plan.offlineReviewRequired,true);
 assert.deepEqual(unknown.plan.remove,[]);
 await assert.rejects(applyRetention(vault,key,unknown,unknown.authentication,now,rules),/OFFLINE_REVIEW/);
 const protectedRules={...rules,offlineBackupIds:[id.toUpperCase()]};
 const held=await planRetention(vault,key,protectedRules,now);
 assert.deepEqual(held.plan.remove,[]);
 await assert.rejects(planRetention(vault,key,{...rules,protectedBackupIds:[randomUUID()]},now),/MISSING_HOLD/);
 await assert.rejects(planRetention(vault,key,{...rules,offlineBackupIds:['-'.repeat(36)]},now),/POLICY/);
 const plan=await planRetention(vault,key,rules,now);
 assert.deepEqual(plan.plan.remove,['old']);
 await assert.rejects(applyRetention(vault,key,plan,plan.authentication,now,protectedRules),/POLICY_CHANGED/);
 assert.equal((await readdir(vault)).length,3);
});
test('AP28: unique unassigned bytes survive, a duplicate vault copy does not count twice',async t=>{
 const {vault,key,now,copy,name}=await setup(t);
 const document='synthetic confidential note';
 await copy(40,'old',{document});
 await copy(30,'different',{document:document+'!' ,linked:true});
 const options={document,linked:true},id=await copy(20,'recent',options);
 await copy(20,'same',{...options,id});
 const held=await planRetention(vault,key,rules,now);
 assert.deepEqual(held.plan.fileHolds,[{name:'old',count:1}]);
 assert.deepEqual(held.plan.remove,[]);
 assert.ok(!JSON.stringify(held).includes(name));
 assert.ok(!JSON.stringify(held).includes(document));
 await copy(5,'latest',options);
 const safe=await planRetention(vault,key,rules,now);
 assert.deepEqual(safe.plan.fileHolds,[]);
 assert.deepEqual(safe.plan.remove,['different','old']);
 const result=await applyRetention(vault,key,safe,safe.authentication,now,rules);
 assert.equal(result.kept,3);
 assert.deepEqual((await readdir(vault)).sort(),['latest','recent','same']);
});
test('AP28: conflicting copies of a single recovery point never count as a valid inventory',async t=>{
 const {vault,key,now,copy}=await setup(t);
 const id=await copy(50,'old');await copy(50,'different',{id,document:'changed'});
 await assert.rejects(planRetention(vault,key,rules,now),/DUPLICATE_ID/);
});
test('AP28: mixed installation proofs block deletion, even with the same key',async t=>{
 const {vault,key,now,copy}=await setup(t);
 await copy(50,'old');await copy(20,'recent');await copy(5,'other',{office:'c'.repeat(64)});
 await assert.rejects(planRetention(vault,key,rules,now),/INSTALLATION/);
 assert.equal((await readdir(vault)).length,3);
});
test('AP28: unresolved catalog references and redirected vault roots fail closed',async t=>{
 const {root,vault,key,now,copy}=await setup(t);
 const alias=join(root,'alias');await symlink(vault,alias,'dir');
 await assert.rejects(planRetention(alias,key,rules,now),/UNKNOWN_ENTRY/);
 await copy(50,'old',{brokenReference:true});
 await assert.rejects(planRetention(vault,key,rules,now),/AMBIGUOUS/);
});
test('AP28 operator CLI reloads current private policy before applying a plan',async t=>{
 const {root,vault,key,copy}=await setup(t);
 const id=await copy(40,'old');await copy(20,'recent');await copy(10,'new');
 const masterKeyFile=join(root,'key'),planFile=join(root,'plan'),config=join(root,'config');
 await writeFile(masterKeyFile,key.toString('hex'),{mode:0o600});
 const change=(offlineBackupIds:string[])=>writeFile(config,JSON.stringify({masterKeyFile,planFile,vault,policy:{...rules,offlineBackupIds}}),{mode:0o600});
 const cli=(action:string,...args:string[])=>spawnSync(process.execPath,['--import','tsx','ops/retention-main.ts',action,config,...args],{encoding:'utf8'});
 await change([]);
 const plan=cli('plan');
 assert.equal(plan.status,0,plan.stderr);
 const signed=JSON.parse(await readFile(planFile,'utf8'));
 assert.equal(signed.authentication,JSON.parse(plan.stdout).approval);
 await change([id]);
 const refused=cli('apply',signed.authentication);
 assert.equal(refused.status,1);
 assert.match(refused.stderr,/POLICY_CHANGED/);
 assert.equal((await readdir(vault)).length,3);
});
