import {randomBytes,scrypt,createHash,createHmac,timingSafeEqual,createCipheriv,createDecipheriv} from 'node:crypto';
import {open} from 'node:fs/promises';
import {constants} from 'node:fs';
import bcrypt from 'bcryptjs';
import {Fault} from '@betreuungsbuero/contracts';
import type {PasswordCrypto} from '@betreuungsbuero/application/identity';
import type {SecretEnvelope} from '@betreuungsbuero/contracts/secrets';
const dummySalt='00000000000000000000000000000000';let running=0;
async function derive(password:string,salt:string){if(running>=4)throw new Fault(429,'RATE_LIMITED','Anmeldung ausgelastet. Bitte erneut versuchen.');running++;try{return await new Promise<Buffer>((resolve,reject)=>scrypt(password,Buffer.from(salt,'hex'),64,{N:131072,r:8,p:1,maxmem:160*1024*1024},(e,key)=>e?reject(e):resolve(key)));}finally{running--;}}
export function identityCrypto(master:Uint8Array):PasswordCrypto{
 if(master.length!==32)throw Error('IDENTITY_MASTER_KEY_INVALID');const key=Buffer.from(master);
 return {token:()=>randomBytes(32).toString('base64url'),digest:v=>createHash('sha256').update(v).digest('hex'),proof:v=>createHmac('sha256',key).update(v).digest('hex'),
  async hash(password){const salt=randomBytes(16).toString('hex');return 'scrypt$131072$8$1$'+salt+'$'+(await derive(password,salt)).toString('hex');},
  async verify(password,hash){if(/^\$2[aby]\$(?:1[0-6])\$[./A-Za-z0-9]{53}$/.test(hash)){await derive(password,dummySalt);return bcrypt.compare(password,hash);}
   const parts=/^scrypt\$131072\$8\$1\$([a-f0-9]{32})\$([a-f0-9]{128})$/.exec(hash),actual=await derive(password,parts?.[1]??dummySalt);return !!parts&&timingSafeEqual(actual,Buffer.from(parts[2],'hex'));},
 };
}
export async function masterKeyFile(path:string){const file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW);try{const stat=await file.stat();if(!stat.isFile()||stat.size>100||process.platform!=='win32'&&(stat.mode&0o077)!==0)throw Error('IDENTITY_MASTER_KEY_PERMISSIONS');const hex=(await file.readFile('utf8')).trim();if(!/^[a-f0-9]{64}$/i.test(hex))throw Error('IDENTITY_MASTER_KEY_INVALID');return Buffer.from(hex,'hex');}finally{await file.close();}}
export function secretCipher(master:Uint8Array,installationId:string){if(master.length!==32)throw Error('SECRET_KEY_INVALID');const key=Buffer.from(master),keyId=createHash('sha256').update(key).digest('hex').slice(0,16);const aad=(address:string)=>Buffer.from('bb-secret.v1\0'+installationId+'\0'+address);
 return {keyId,seal(address:string,text:string):SecretEnvelope{const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(aad(address));const bytes=Buffer.concat([cipher.update(text,'utf8'),cipher.final()]);return {version:1,keyId,iv:iv.toString('hex'),tag:cipher.getAuthTag().toString('hex'),data:bytes.toString('base64')};},
  open(address:string,e:SecretEnvelope){try{if(e.version!==1||e.keyId!==keyId||!/^[a-f0-9]{24}$/.test(e.iv)||!/^[a-f0-9]{32}$/.test(e.tag))throw Error();const cipher=createDecipheriv('aes-256-gcm',key,Buffer.from(e.iv,'hex'));cipher.setAAD(aad(address));cipher.setAuthTag(Buffer.from(e.tag,'hex'));return Buffer.concat([cipher.update(Buffer.from(e.data,'base64')),cipher.final()]).toString('utf8');}catch{throw new Fault(503,'SECRET_UNAVAILABLE','Geheimnis kann nicht entschlüsselt werden. Schlüssel und Sicherung prüfen.');}},
 };
}
