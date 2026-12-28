import type {TestContext} from 'node:test';
import {randomUUID} from 'node:crypto';
import {fixture} from '../../tools/test-lab/fixture.ts';
import {bootstrapIdentity} from '../../ops/identity-install.ts';
import {identityRuntime} from '../../ops/identity-runtime.ts';
import {emptyPermissions,blankProfile} from '@betreuungsbuero/contracts/identity';
export const identityPassword='Synthetische Passphrase AP22!';
export async function identityFixture(t:TestContext,empty=false){const db=await fixture();t.after(()=>db.close());const master=Buffer.alloc(32,22),installation=(await db.pool.query('SELECT * FROM poc_installation')).rows[0];if(!empty)await bootstrapIdentity(db.pool,{id:'100',username:'admin22',displayName:'Synthetische Administration',password:identityPassword},master);const services=await identityRuntime(db.writerPool,master,{id:installation.installation_id,environment:'production'},async(_a,_i,v)=>v==='valid-key'?'valid':'rejected',false);const revision=async()=>Number((await db.pool.query('SELECT revision FROM poc_identity_state')).rows[0].revision);const user=async(id:string,extra:Record<string,unknown>={})=>services.identity.change('100',{id,action:'user',value:{username:'user'+id,displayName:'Person '+id,active:true,onlineAllowed:false,administrator:false,permissions:emptyPermissions(),profile:blankProfile(),...extra},mutationId:randomUUID(),expectedRevision:await revision()});return {db,master,installation,services,revision,user};}
