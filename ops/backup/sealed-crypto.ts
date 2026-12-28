import {createCipheriv,createDecipheriv,createHash,hkdfSync,randomBytes} from 'node:crypto';
import {open} from 'node:fs/promises';
import {regular,type FileProof} from './files.ts';

const domain='betreuungsbuero-sealed-backup.v1';
export function archiveKey(master:Uint8Array,salt:string){
 if(master.length!==32||!/^[a-f0-9]{64}$/.test(salt))throw Error('BACKUP_KEY_INVALID');
 return Buffer.from(hkdfSync('sha256',master,Buffer.from(salt,'hex'),domain,32));
}
const aad=(context:string)=>Buffer.from(domain+'\0'+context);
export function sealBytes(bytes:Uint8Array,key:Uint8Array,context:string){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(aad(context));
 return Buffer.concat([iv,cipher.update(bytes),cipher.final(),cipher.getAuthTag()]);
}
export function openBytes(bytes:Uint8Array,key:Uint8Array,context:string){
 try{if(bytes.length<28)throw Error();const value=Buffer.from(bytes),cipher=createDecipheriv('aes-256-gcm',key,value.subarray(0,12));
  cipher.setAAD(aad(context));cipher.setAuthTag(value.subarray(-16));return Buffer.concat([cipher.update(value.subarray(12,-16)),cipher.final()]);
 }catch{throw Error('BACKUP_DECRYPTION_FAILED');}
}
// Ciphertexts use a 12-byte random nonce, streamed GCM ciphertext and a 16-byte tag.
// Decrypted bytes must stay in an unpublished staging directory until the tag and hash pass.
export async function sealFile(source:string,target:string,key:Uint8Array,context:string,expected:FileProof){
 const input=await regular(source);let output:Awaited<ReturnType<typeof open>>|undefined;
 try{output=await open(target,'wx',0o600);const before=await input.stat(),iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv),hash=createHash('sha256');let bytes=0;
  cipher.setAAD(aad(context));await output.writeFile(iv);
  for await(const chunk of input.createReadStream({autoClose:false})){bytes+=chunk.length;hash.update(chunk);await output.writeFile(cipher.update(chunk));}
  const after=await input.stat();if(bytes!==expected.bytes||hash.digest('hex')!==expected.sha256||before.size!==after.size||before.mtimeMs!==after.mtimeMs)throw Error('BACKUP_FILE_CHANGED');
  await output.writeFile(cipher.final());await output.writeFile(cipher.getAuthTag());await output.sync();
 }finally{await input.close();await output?.close();}
}
export async function openFile(source:string,target:string|undefined,key:Uint8Array,context:string,expected:FileProof){
 const input=await regular(source);let output:Awaited<ReturnType<typeof open>>|undefined;
 try{const before=await input.stat();if(before.size!==expected.bytes+28)throw Error('BACKUP_CIPHERTEXT_LENGTH');
  const iv=Buffer.alloc(12),tag=Buffer.alloc(16);if((await input.read(iv,0,12,0)).bytesRead!==12||(await input.read(tag,0,16,before.size-16)).bytesRead!==16)throw Error('BACKUP_CIPHERTEXT_LENGTH');
  const cipher=createDecipheriv('aes-256-gcm',key,iv);cipher.setAAD(aad(context));cipher.setAuthTag(tag);const hash=createHash('sha256');let bytes=0;
  if(target)output=await open(target,'wx',0o600);
  if(expected.bytes)for await(const chunk of input.createReadStream({start:12,end:before.size-17,autoClose:false})){const clear=cipher.update(chunk);bytes+=clear.length;hash.update(clear);if(output)await output.writeFile(clear);}
  let final:Buffer;try{final=cipher.final();}catch{throw Error('BACKUP_DECRYPTION_FAILED');}hash.update(final);bytes+=final.length;if(output)await output.writeFile(final);
  const after=await input.stat();if(bytes!==expected.bytes||hash.digest('hex')!==expected.sha256||before.size!==after.size||before.mtimeMs!==after.mtimeMs)throw Error('BACKUP_FILE_INTEGRITY');
  await output?.sync();
 }finally{await input.close();await output?.close();}
}
