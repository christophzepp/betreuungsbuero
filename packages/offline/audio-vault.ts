import {createVault,openVault,revise,parseEnvelope,type Vault} from './vault-crypto.ts';
import {requireValue,type Scope,type Envelope,OfflineError} from './vault-model.ts';
import {requireOfflineEdit} from './policy.ts';
export const audioDatabase='server-first-audio-v1',maximumAudioBytes=20*1024*1024;
export type AudioWork={kind:'audio-v1';target:string;baseVersionId:string;name:string;type:string;lastModified:number;chunks:number;bytes:number;finished:boolean};
type Chunk={iv:Uint8Array;ciphertext:ArrayBuffer;bytes:number};
function parse(value:unknown):AudioWork{
 const v=value as AudioWork;requireValue(v&&v.kind==='audio-v1'&&typeof v.target==='string'&&v.target.length<500&&typeof v.baseVersionId==='string'&&(v.baseVersionId===''||/^[-a-f0-9]{36}$/.test(v.baseVersionId))&&typeof v.name==='string'&&v.name.length<250&&typeof v.type==='string'&&v.type.length<150&&Number.isSafeInteger(v.lastModified)&&v.lastModified>0&&Number.isSafeInteger(v.chunks)&&v.chunks>=0&&v.chunks<=10000&&Number.isSafeInteger(v.bytes)&&v.bytes>=0&&v.bytes<=maximumAudioBytes&&typeof v.finished==='boolean');return v;
}
async function connect(){return new Promise<IDBDatabase>((resolve,reject)=>{const request=indexedDB.open(audioDatabase,1);let blocked=false;request.onupgradeneeded=()=>{request.result.createObjectStore('recordings');request.result.createObjectStore('chunks');};request.onerror=()=>reject(request.error);request.onblocked=()=>{blocked=true;reject(Error('Aufnahmespeicher ist blockiert.'));};request.onsuccess=()=>{if(blocked){request.result.close();return;}request.result.onversionchange=()=>request.result.close();resolve(request.result);};});}
const equal=(a:unknown,b:unknown)=>JSON.stringify(a??null)===JSON.stringify(b??null);
const aad=(envelope:Envelope,index:number,bytes:number)=>new TextEncoder().encode(JSON.stringify(['audio-chunk.v1',envelope.vaultId,envelope.scope,index,bytes]));
export async function readAudio(slot:string):Promise<Envelope|null>{const db=await connect();try{return await new Promise((resolve,reject)=>{const tx=db.transaction('recordings','readonly'),get=tx.objectStore('recordings').get(slot);tx.onabort=()=>reject(tx.error);tx.oncomplete=()=>{try{resolve(get.result?parseEnvelope(get.result):null);}catch(e){reject(e);}};});}finally{db.close();}}
async function commit(slot:string,expected:Envelope|null,next:Envelope,chunk?:{index:number;value:Chunk}){
 const db=await connect();try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction(['recordings','chunks'],'readwrite',{durability:'strict'}),store=tx.objectStore('recordings'),get=store.get(slot);let failure:unknown;
  tx.onabort=()=>reject(failure??tx.error);tx.oncomplete=()=>resolve();get.onsuccess=()=>{try{if(!equal(get.result,expected))throw new OfflineError('LOCAL_CONFLICT','Eine andere Seite hat die lokale Aufnahme geändert. Beide Fassungen zuerst sichern.');if(chunk)tx.objectStore('chunks').add(chunk.value,[next.vaultId,chunk.index]);store.put(next,slot);}catch(e){failure=e;tx.abort();}};
 });}finally{db.close();}
}
export async function createAudio(slot:string,scope:Scope,password:string,meta:Pick<AudioWork,'target'|'baseVersionId'|'name'|'type'|'lastModified'>){
 requireOfflineEdit(scope);const vault=await createVault<AudioWork>({kind:'audio-v1',...meta,chunks:0,bytes:0,finished:false},scope,password,parse);await commit(slot,null,vault.envelope);return vault;
}
export async function appendAudio(slot:string,vault:Vault<AudioWork>,data:Blob){
 requireOfflineEdit(vault.envelope.scope);requireValue(!vault.work.finished&&data.size>0&&vault.work.bytes+data.size<=maximumAudioBytes,'Die Aufnahme ist voll oder bereits abgeschlossen.');
 const bytes=await data.arrayBuffer(),iv=crypto.getRandomValues(new Uint8Array(12)),ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(vault.envelope,vault.work.chunks,data.size)},vault.key,bytes);
 const next=await revise(vault,{...vault.work,chunks:vault.work.chunks+1,bytes:vault.work.bytes+data.size},parse);await commit(slot,vault.envelope,next.envelope,{index:vault.work.chunks,value:{iv,ciphertext,bytes:data.size}});return next;
}
export async function finishAudio(slot:string,vault:Vault<AudioWork>){const next=await revise(vault,{...vault.work,finished:true},parse);await commit(slot,vault.envelope,next.envelope);return next;}
export async function recoverAudio(slot:string,password:string,scope:Pick<Scope,'origin'|'actor'|'installationId'>,target:string){
 const envelope=await readAudio(slot);requireValue(envelope,'Keine lokale Aufnahme vorhanden.');
 requireValue(envelope.scope.actor===scope.actor&&envelope.scope.installationId===scope.installationId&&envelope.scope.mode==='form-draft','Aufnahme gehört zu einem anderen Zugang oder Büro.');
 const vault=await openVault<AudioWork>(envelope,password,scope.origin,parse);requireValue(vault.work.target===target,'Aufnahme gehört zu einem anderen Dokument.');
 const db=await connect();let chunks:Chunk[];
 try{chunks=await new Promise((resolve,reject)=>{const tx=db.transaction(['recordings','chunks'],'readonly'),header=tx.objectStore('recordings').get(slot),get=tx.objectStore('chunks').getAll(IDBKeyRange.bound([envelope.vaultId,0],[envelope.vaultId,10000]));tx.onabort=()=>reject(tx.error);tx.oncomplete=()=>{if(!equal(header.result,envelope))reject(Error('Aufnahme wurde während der Wiederherstellung geändert.'));else resolve(get.result);};});}finally{db.close();}
 requireValue(chunks.length===vault.work.chunks,'Teile der Aufnahme fehlen.');const clear:ArrayBuffer[]=[];let count=0;
 for(const [index,chunk] of chunks.entries()){requireValue(chunk.iv instanceof Uint8Array&&chunk.iv.length===12&&chunk.ciphertext instanceof ArrayBuffer&&Number.isSafeInteger(chunk.bytes)&&chunk.bytes>0&&count+chunk.bytes<=maximumAudioBytes&&chunk.ciphertext.byteLength===chunk.bytes+16,'Aufnahmeteil ist beschädigt.');
  try{clear.push(await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(chunk.iv),additionalData:aad(envelope,index,chunk.bytes)},vault.key,chunk.ciphertext));}catch{throw Error('Aufnahmeteil kann nicht entschlüsselt werden.');}count+=chunk.bytes;
 }
 requireValue(count===vault.work.bytes,'Aufnahme ist unvollständig.');return {vault,file:new File(clear,vault.work.name,{type:vault.work.type,lastModified:vault.work.lastModified})};
}
export async function removeAudio(slot:string,expected:Envelope){
 const db=await connect();try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction(['recordings','chunks'],'readwrite',{durability:'strict'}),store=tx.objectStore('recordings'),get=store.get(slot);let failure:unknown;tx.oncomplete=()=>resolve();tx.onabort=()=>reject(failure??tx.error);get.onsuccess=()=>{try{if(!equal(get.result,expected))throw Error('Lokale Aufnahme wurde inzwischen geändert und bleibt erhalten.');store.delete(slot);tx.objectStore('chunks').delete(IDBKeyRange.bound([expected.vaultId,0],[expected.vaultId,10000]));}catch(e){failure=e;tx.abort();}};});}finally{db.close();}
}
