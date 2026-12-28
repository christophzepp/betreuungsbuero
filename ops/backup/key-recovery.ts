import {scrypt,randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import {sealBytes,openBytes} from './sealed-crypto.ts';
type Recovery={schemaVersion:1;kind:'backup-key-recovery';kdf:'scrypt-131072-8-1';salt:string;fingerprint:string;data:string};
const fingerprint=(key:Uint8Array)=>createHash('sha256').update('bb-recovery-fingerprint.v1\0').update(key).digest('hex');
async function derive(passphrase:string,salt:string){
 if(typeof passphrase!=='string'||Buffer.byteLength(passphrase)<20||Buffer.byteLength(passphrase)>1024||!/^[a-f0-9]{64}$/.test(salt))throw Error('BACKUP_RECOVERY_INPUT');
 return new Promise<Buffer>((resolve,reject)=>scrypt(passphrase,Buffer.from(salt,'hex'),32,{N:131072,r:8,p:1,maxmem:160*1024*1024},(error,key)=>error?reject(error):resolve(key)));
}
const context=(e:Omit<Recovery,'data'>)=>JSON.stringify(e);
export async function sealRecoveryKey(master:Uint8Array,passphrase:string):Promise<Recovery>{
 if(master.length!==32)throw Error('BACKUP_KEY_INVALID');
 const header:Omit<Recovery,'data'>={schemaVersion:1,kind:'backup-key-recovery',kdf:'scrypt-131072-8-1',salt:randomBytes(32).toString('hex'),fingerprint:fingerprint(master)},key=await derive(passphrase,header.salt);
 try{return {...header,data:sealBytes(master,key,context(header)).toString('base64')};}finally{key.fill(0);}
}
export async function openRecoveryKey(value:unknown,passphrase:string){
 const e=value as Recovery;if(!e||e.schemaVersion!==1||e.kind!=='backup-key-recovery'||e.kdf!=='scrypt-131072-8-1'||typeof e.salt!=='string'||!/^[a-f0-9]{64}$/.test(e.fingerprint)||typeof e.data!=='string'||!/^[-A-Za-z0-9+/=]{80}$/.test(e.data)||Object.keys(e).sort().join(',')!=='data,fingerprint,kdf,kind,salt,schemaVersion')throw Error('BACKUP_RECOVERY_INVALID');
 const key=await derive(passphrase,e.salt),{data,...header}=e;
 try{const master=openBytes(Buffer.from(data,'base64'),key,context(header));if(master.length!==32||!timingSafeEqual(Buffer.from(fingerprint(master),'hex'),Buffer.from(e.fingerprint,'hex'))){master.fill(0);throw Error('BACKUP_RECOVERY_INVALID');}return master;}finally{key.fill(0);}
}
