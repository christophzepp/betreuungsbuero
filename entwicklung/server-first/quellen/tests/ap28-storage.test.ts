import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,rm,readdir,realpath,writeFile,rename,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes,randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {storageState,copyStorage,unchangedStorage} from '../ops/backup/storage.ts';
import {syntheticArchive} from './helpers/sealed-backup.ts';
import {authenticate} from '../ops/backup/files.ts';
import {sealBackup} from '../ops/backup/sealed.ts';
import {inspect} from '../ops/restore/comparison.ts';

test('AP09 exact staging names, unreferenced objects, additions and replacement during backup',async t=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'ap09-storage-')));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const docs=join(root,'docs'),output=join(root,'snapshot'),id=randomUUID(),key='objects/'+id+'.blob';
 for(const name of ['objects','staging','office/objects','office/staging'])await mkdir(join(docs,name),{recursive:true});
 await writeFile(join(docs,key),'older');
 await writeFile(join(docs,'office',key),'office');
 await writeFile(join(docs,'staging',id+'.blob.'+randomUUID()+'.part'),'incomplete');
 const state=await storageState(docs,'documents');
 assert.equal(state.length,2);
 const copies=await copyStorage(docs,'documents',output,state);
 assert.equal(copies.length,2);
 assert.equal(await readFile(join(output,'documents',key),'utf8'),'older');
 assert.equal(await readFile(join(output,'documents','office',key),'utf8'),'office');
 await unchangedStorage(docs,'documents',state);
 const next=join(docs,'objects',randomUUID()+'.blob');
 await writeFile(next,'newer');
 await assert.rejects(unchangedStorage(docs,'documents',state),/STORAGE_CHANGED/);
 await rename(next,join(docs,key));
 await assert.rejects(unchangedStorage(docs,'documents',state),/STORAGE_CHANGED/);
 for(const name of ['.unconfirmed','stage.tmp','staging/notes.pdf','office/staging/orphan','objects/.hidden']){
  await writeFile(join(docs,name),'unknown');
  await assert.rejects(storageState(docs,'documents'),/UNEXPECTED_DOCUMENT_FILE/);
  await rm(join(docs,name));
 }
 await writeFile(join(docs,'.restore-quarantine'),id);
 await assert.rejects(storageState(docs,'documents'),/QUARANTINED/);
});
test('AP20 only recognizable PDF scratch files may be omitted',async t=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'ap20-artifacts-')));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const id=randomUUID();
 await writeFile(join(root,id+'.'+randomUUID()+'.tmp'),'partial');
 for(const area of ['pdf-v1','file-annotations-v1']){
  await mkdir(join(root,area,'objects'),{recursive:true});
  await writeFile(join(root,area,'objects','.'+randomUUID()),'partial');
  await mkdir(join(root,area,'exports',id),{recursive:true});
  await writeFile(join(root,area,'exports',id,'.'+randomUUID()),'partial');
  await writeFile(join(root,area,'exports',id,'manifest.json'),'{}');
 }
 assert.equal((await storageState(root,'artifacts')).length,2);
 await writeFile(join(root,'keep.tmp'),'unknown');
 await assert.rejects(storageState(root,'artifacts'),/UNEXPECTED_ARTIFACT_FILE/);
});
test('AP28/AP30 compare two sealed backups without a plaintext extraction or activation',async t=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'ap28-compare-')));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const key=randomBytes(32),masterKeyFile=join(root,'key'),config=join(root,'private.json');
 const {archive,manifest}=await syntheticArchive(root,key);
 await writeFile(masterKeyFile,key.toString('hex'),{mode:0o600});
 const paths=[];
 for(let i=0;i<3;i++){
  const tables=[...manifest.tables,...['poc_cases','poc_access','poc_identity_state'].map(name=>({
   name:'public.'+name,rows:1,sha256:(name==='poc_access'&&i>0?'c':'a').repeat(64)
  }))];
  const body=JSON.stringify({...manifest,id:randomUUID(),tables,createdAt:new Date(Date.now()-(3-i)*1000).toISOString()});
  await writeFile(join(archive,'manifest.json'),body);
  await writeFile(join(archive,'manifest.hmac'),authenticate(body,key)+'\n');
  paths.push(join(root,'copy-'+i));
  await sealBackup(archive,paths[i],key);
 }
 await writeFile(config,JSON.stringify({archive:paths[0],latest:paths[1],masterKeyFile}),{mode:0o600});
 const files=await readdir(root);
 const delta=await inspect(paths[0],paths[1],masterKeyFile,true);
 assert.equal(delta.permissions.changed,1);assert.equal(delta.activationAllowed,false);
 assert.equal((await inspect(paths[1],paths[2],masterKeyFile,true)).status,'no-observed-difference');
 const cli=()=>spawnSync(process.execPath,['--import','tsx','ops/backup-main.ts','compare-sealed',config],{encoding:'utf8'});
 const result=cli();
 assert.equal(result.status,2,result.stderr);
 assert.deepEqual(JSON.parse(result.stdout),delta);
 for(const secret of ['poc_access',root,key.toString('hex'),manifest.id])assert.ok(!result.stdout.includes(secret));
 await writeFile(join(paths[1],'00000000.enc'),'broken');
 const failed=cli();assert.equal(failed.status,1);assert.equal(failed.stdout,'');
 assert.ok(!failed.stderr.includes(root));
 assert.deepEqual(await readdir(root),files);
});
