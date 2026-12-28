import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,readdir,cp,lstat,symlink,realpath} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes,randomUUID} from 'node:crypto';
import {sealBackup,verifySealed,unsealBackup} from '../ops/backup/sealed.ts';
import {sealRecoveryKey,openRecoveryKey} from '../ops/backup/key-recovery.ts';
import {authenticate,proof} from '../ops/backup/files.ts';
import {verifyBackup} from '../ops/restore/restore.ts';

import {syntheticArchive} from './helpers/sealed-backup.ts';
test('AP28 encrypted backup roundtrip hides plaintext, authenticates metadata and retains originals',async t=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'ap28-sealed-')));t.after(()=>rm(root,{recursive:true,force:true}));const key=randomBytes(32),{archive,manifest}=await syntheticArchive(root,key),sealed=join(root,'sealed');
 const result=await sealBackup(archive,sealed,key);assert.equal(result.verified,true);assert.equal(result.backupId,manifest.id);assert.equal(result.encrypted,true);
 for(const name of await readdir(sealed)){const bytes=await readFile(join(sealed,name));assert.equal(bytes.includes('Synthetic confidential database'),false);assert.equal(bytes.includes('database.dump'),false);assert.equal(bytes.includes(key),false);}
 const restored=await unsealBackup(sealed,join(root,'opened'),key);assert.equal(restored.activated,false);assert.deepEqual(await verifyBackup(restored.archive,key),manifest);
 for(const file of manifest.files)assert.deepEqual(await readFile(join(restored.archive,file.path)),await readFile(join(archive,file.path)));
 assert.equal((await lstat(archive)).isDirectory(),true);await assert.rejects(unsealBackup(sealed,join(root,'opened'),key),/DESTINATION_EXISTS/);
 await assert.rejects(sealBackup(archive,join(archive,'overlap'),key),/DESTINATION_OVERLAP/);
 if(process.platform!=='win32')assert.equal((await lstat(join(sealed,'catalog.enc'))).mode&0o077,0);
});
test('AP28 wrong keys, corrupt ciphertext, missing/extra files, substitutions and symlinks fail closed',async t=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'ap28-negative-')));t.after(()=>rm(root,{recursive:true,force:true}));const key=randomBytes(32),{archive}=await syntheticArchive(root,key),sealed=join(root,'sealed');await sealBackup(archive,sealed,key);
 await assert.rejects(verifySealed(sealed,randomBytes(32)),/DECRYPTION_FAILED/);
 const damaged=join(root,'damaged');await cp(sealed,damaged,{recursive:true});const object=join(damaged,'00000000.enc'),original=await readFile(object),corrupt=Buffer.from(original);corrupt[100]^=1;await writeFile(object,corrupt);
 await assert.rejects(verifySealed(damaged,key),/DECRYPTION_FAILED/);await assert.rejects(unsealBackup(damaged,join(root,'bad-open'),key),/DECRYPTION_FAILED/);await assert.rejects(lstat(join(root,'bad-open')),{code:'ENOENT'});
 await writeFile(object,original.subarray(0,-1));await assert.rejects(verifySealed(damaged,key),/CIPHERTEXT_LENGTH/);
 await writeFile(object,original);await writeFile(join(damaged,'extra'),'unexpected');await assert.rejects(verifySealed(damaged,key),/CIPHERTEXT_INVENTORY/);await rm(join(damaged,'extra'));
 await rm(object);await assert.rejects(verifySealed(damaged,key),/CIPHERTEXT_INVENTORY/);
 await symlink(join(sealed,'00000000.enc'),object);await assert.rejects(verifySealed(damaged,key),/SYMLINK/);await rm(object);
 const second=join(root,'second');await sealBackup(archive,second,key);await cp(join(second,'00000000.enc'),object);await assert.rejects(verifySealed(damaged,key),/DECRYPTION_FAILED/);
 await writeFile(join(damaged,'header.json'),'{}');await assert.rejects(verifySealed(damaged,key),/HEADER_INVALID/);
});
test('AP28 recovery kit restores the actual backup key, rejects a wrong phrase and cannot alter KDF cost',async t=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'ap28-recovery-')));t.after(()=>rm(root,{recursive:true,force:true}));const master=randomBytes(32),phrase='synthetic recovery phrase - do not use',kit=await sealRecoveryKey(master,phrase);
 assert.equal(JSON.stringify(kit).includes(master.toString('hex')),false);assert.equal(JSON.stringify(kit).includes(phrase),false);
 const recovered=await openRecoveryKey(JSON.parse(JSON.stringify(kit)),phrase);assert.deepEqual(recovered,master);
 const {archive}=await syntheticArchive(root,master),sealed=join(root,'sealed');await sealBackup(archive,sealed,master);assert.equal((await verifySealed(sealed,recovered)).verified,true);recovered.fill(0);
 await assert.rejects(openRecoveryKey(kit,'different synthetic recovery phrase'),/DECRYPTION_FAILED/);
 await assert.rejects(openRecoveryKey({...kit,kdf:'scrypt-1-1-1'},phrase),/RECOVERY_INVALID/);
 await assert.rejects(sealRecoveryKey(master,'short'),/RECOVERY_INPUT/);
});

test('AP28 file queue bounds concurrency, drains in-flight IO on failure and preserves catalog indexes',async()=>{
 const {mapFiles}=await import('../ops/backup/files.ts');
 const items=Array.from({length:31},(_,i)=>'file-'+i);
 let active=0,peak=0;
 const order=await mapFiles(items,async(name,index)=>{
  peak=Math.max(peak,++active);
  await new Promise(resolve=>setTimeout(resolve,index%3));
  active--;
  return [name,index];
 });
 assert.deepEqual(order,items.map((name,i)=>[name,i]));
 assert.equal(peak,4);assert.equal(active,0);
 const started:number[]=[],finished:number[]=[];
 const fault=new Error('Synthetic write failure');
 await assert.rejects(mapFiles(items,async(_,index)=>{
  started.push(index);
  if(index===1)throw fault;
  await new Promise(resolve=>setTimeout(resolve,10));
  finished.push(index);
 }),e=>e===fault);
 assert.deepEqual(started,[0,1,2,3]);
 assert.deepEqual(finished.sort(),[0,2,3]);
 assert.deepEqual(await mapFiles([],async()=>assert.fail()),[]);
});
