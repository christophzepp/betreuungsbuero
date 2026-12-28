import {AsyncLocalStorage} from 'node:async_hooks';
import {lookup} from 'node:dns/promises';
import {isIP,type LookupFunction} from 'node:net';
export type PrivateTarget={host:string;port:number;addresses:string[]};
export type ProviderNetwork={privateTargets:PrivateTarget[]};
const context=new AsyncLocalStorage<ProviderNetwork>();
export function providerNetwork(raw:unknown):ProviderNetwork{
 if(!raw||typeof raw!=='object'||Object.keys(raw).join()!=='privateTargets'||!Array.isArray((raw as ProviderNetwork).privateTargets))throw Error('PROVIDER_NETWORK_CONFIG');
 const value=structuredClone(raw) as ProviderNetwork;if(value.privateTargets.length>100)throw Error('PROVIDER_NETWORK_CONFIG');
 for(const t of value.privateTargets){if(Object.keys(t).sort().join()!=='addresses,host,port'||typeof t.host!=='string'||!/^[-a-z0-9.:]+$/i.test(t.host)||!Number.isInteger(t.port)||t.port<1||t.port>65535||!Array.isArray(t.addresses)||!t.addresses.length||t.addresses.length>16||t.addresses.some(a=>!isIP(a)))throw Error('PROVIDER_NETWORK_CONFIG');}
 return value;
}
export const withProviderNetwork=<T>(policy:ProviderNetwork,run:()=>T):T=>context.run(policy,run);
export function publicAddress(ip:string):boolean{
 if(isIP(ip)===4){const [a,b,c]=ip.split('.').map(Number);return !(a===0||a===10||a===127||a>=224||a===100&&b>=64&&b<=127||a===169&&b===254||a===172&&b>=16&&b<=31||a===192&&(b===168||b===0||b===88&&c===99)||a===198&&(b===18||b===19||b===51&&c===100)||a===203&&b===0&&c===113);}
 if(isIP(ip)!==6)return false;
 const normalized=new URL('http://['+ip+']/').hostname.slice(1,-1).toLowerCase();
 // Global unicast only; exclude documentation, transition and special-purpose ranges.
 return /^[23]/.test(normalized)&&!/^2001:(?:db8:|(?:[0-1]?[0-9a-f]{1,2}):)/.test(normalized)&&!normalized.startsWith('2002:')&&!normalized.startsWith('3fff:');
}
export async function providerAddresses(host:string,port:number,resolve:typeof lookup=lookup,policy=context.getStore()??{privateTargets:[]}):Promise<{address:string;family:number}[]>{
 host=host.replace(/^\[|\]$/g,'').toLowerCase();if(!host||host.includes('%')||host.endsWith('.'))throw Error('PROVIDER_TARGET_DENIED');
 const approved=policy.privateTargets.find(t=>t.host.toLowerCase()===host&&t.port===port);
 let timer:ReturnType<typeof setTimeout>|undefined;const rows=await Promise.race([isIP(host)?Promise.resolve([{address:host,family:isIP(host)}]):resolve(host,{all:true,verbatim:true}),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('PROVIDER_DNS_TIMEOUT')),5000);timer.unref();})]).finally(()=>clearTimeout(timer));
 if(!rows.length||rows.length>16||rows.some(r=>!publicAddress(r.address)&&!approved?.addresses.includes(r.address)))throw Error('PROVIDER_TARGET_DENIED');
 return rows;
}
export function providerLookup(port:number,allowLoopback=false):LookupFunction{return ((host:string,options:any,callback:any)=>{const policy=context.getStore()??{privateTargets:[]};const selected=allowLoopback&&host==='127.0.0.1'?{privateTargets:[...policy.privateTargets,{host,port,addresses:['127.0.0.1']}]}:policy;void providerAddresses(host,port,lookup,selected).then(rows=>{if(options?.all)callback(null,rows);else callback(null,rows[0].address,rows[0].family);},()=>callback(Error('PROVIDER_TARGET_DENIED')));}) as LookupFunction;}
export function providerPrivateTarget(host:string,port:number){return (context.getStore()?.privateTargets??[]).some(t=>t.host.toLowerCase()===host.replace(/^\[|\]$/g,'').toLowerCase()&&t.port===port);}
