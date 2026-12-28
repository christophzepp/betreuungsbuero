import {parseWork,type Work,type Scope,type Envelope} from './model.ts';
import * as vault from './vault-crypto.ts';
export {parseEnvelope,maxEnvelopeBytes} from './vault-crypto.ts';
export type Vault<T=Work> = vault.Vault<T>;
export const seal=<T=Work>(work:T,key:CryptoKey,previous:Omit<Envelope,'ciphertext'|'iv'>,validate:(v:unknown)=>T=parseWork as (v:unknown)=>T)=>vault.seal(work,key,previous,validate);
export const createVault=<T=Work>(work:T,scope:Scope,password:string,validate:(v:unknown)=>T=parseWork as (v:unknown)=>T)=>vault.createVault(work,scope,password,validate);
export const openVault=<T=Work>(value:unknown,password:string,origin:string,validate:(v:unknown)=>T=parseWork as (v:unknown)=>T)=>vault.openVault(value,password,origin,validate);
export const revise=<T=Work>(previous:Vault<T>,work:T,validate:(v:unknown)=>T=parseWork as (v:unknown)=>T)=>vault.revise(previous,work,validate);
