import {Fault} from '@betreuungsbuero/contracts';
import {keys,scheduleId} from '@betreuungsbuero/contracts/scheduling';
import {secretMeta,type SecretMeta,type SecretEnvelope,type SecretArea} from '@betreuungsbuero/contracts/secrets';
import type {IdentityReceipt} from '@betreuungsbuero/contracts/identity';
export type StoredSecret=SecretMeta&{envelope:SecretEnvelope};
export type SecretTest = {
 meta: ReturnType<typeof secretMeta>; action:'test'; mutationId:string; expectedRevision:number; fingerprint:string;
};
export interface SecretRepository {
 list(actor:string):Promise<SecretMeta[]>;
 resolve(actor:string,id:string,area:SecretArea):Promise<StoredSecret|null>;
 change(actor:string,command:Record<string,unknown>):Promise<IdentityReceipt>;
 test(actor:string,command:SecretTest,probe:(stored:StoredSecret)=>ReturnType<SecretTester>):Promise<IdentityReceipt>;
}
export interface SecretCrypto{seal(address:string,value:string):SecretEnvelope;open(address:string,envelope:SecretEnvelope):string;proof(value:string):string;}
export type SecretTester=(area:SecretArea,id:string,value:string)=>Promise<'valid'|'rejected'|'unavailable'>;
const address=(m:Pick<SecretMeta,'scope'|'owner'|'id'|'area'>)=>JSON.stringify([m.scope,m.owner,m.id,m.area]);
export function secrets(repo:SecretRepository,crypto:SecretCrypto,tester?:SecretTester){return {
 list:(actor:string)=>repo.list(actor),
 async change(actor:string,input:unknown){keys(input,['meta','action','value','mutationId','expectedRevision']);const meta={...secretMeta(input.meta)};scheduleId(input.mutationId);if(!Number.isSafeInteger(input.expectedRevision)||Number(input.expectedRevision)<1||typeof input.action!=='string'||!['save','remove','test'].includes(input.action)||typeof input.value!=='string'||input.value.length>128000||input.action==='save'&&!input.value.trim()||input.action!=='save'&&input.value!=='')throw new Fault(422,'INVALID_INPUT','Geheimnis und Vorgang prüfen.');
  const fingerprint=crypto.proof(JSON.stringify([actor,meta.scope,meta.owner,meta.id,meta.area,meta.label,input.action,input.value,input.mutationId,input.expectedRevision]));
  if(input.action==='test'){
   return repo.test(actor,{meta,action:'test',mutationId:String(input.mutationId),expectedRevision:Number(input.expectedRevision),fingerprint},async stored=>{
    const value=crypto.open(address(stored),stored.envelope);
    try { return tester ? await tester(stored.area,stored.id,value) : 'unavailable'; }
    catch { return 'unavailable'; }
   });
  }
  const c:Record<string,unknown>={meta,action:input.action,mutationId:input.mutationId,expectedRevision:input.expectedRevision,fingerprint};
  if(input.action==='save'){c.envelope=crypto.seal(address(meta),input.value);c.secretFingerprint=crypto.proof(input.value).slice(0,16);}
  return repo.change(actor,c);
 },
 // Composition-only method. No HTTP route returns the decrypted result.
 async resolve(actor:string,id:string,area:SecretArea){const stored=await repo.resolve(actor,id,area);return stored?{value:crypto.open(address(stored),stored.envelope),source:stored.scope,revision:stored.revision}:null;},
};}
export type Secrets=ReturnType<typeof secrets>;
