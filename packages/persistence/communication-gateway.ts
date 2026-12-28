import {providerFetch} from './provider-fetch.ts';
import {withProviderNetwork} from './provider-network.ts';
import type {CommunicationProvider,CommunicationResult} from '@betreuungsbuero/application/communication';
import type {CommunicationEntry} from '@betreuungsbuero/contracts/communication';
import {Fault} from '@betreuungsbuero/contracts';
export type CommunicationGateway={connector:string;accountId:string;url:string;authorization:string};
// Operator-configured gateway protocol. Never accepts an endpoint or credential from an HTTP command.
export function communicationGateway(configs:CommunicationGateway[],options:{allowLoopback?:boolean;timeoutMs?:number}={}):CommunicationProvider{
 const request:typeof fetch=(url,init)=>options.allowLoopback?withProviderNetwork({privateTargets:[{host:'127.0.0.1',port:Number(new URL(String(url)).port),addresses:['127.0.0.1']}]},()=>providerFetch(url,init)):providerFetch(url,init);
 const index=new Map<string,CommunicationGateway>();
 for(const c of configs){const u=new URL(c.url);if(u.username||u.password||u.hash||u.search||u.pathname!=='/'||u.protocol!=='https:'&&!(options.allowLoopback&&u.protocol==='http:'&&u.hostname==='127.0.0.1')||!c.authorization||/[\r\n]/.test(c.authorization)||index.has(c.accountId))throw Error('COMMUNICATION_GATEWAY_CONFIG');index.set(c.accountId,c);}
 function config(account:CommunicationEntry){const c=index.get(account.id);if(!c||c.connector!==account.value.data.connector)throw new Fault(503,'COMMUNICATION_UNAVAILABLE','Für dieses Konto fehlt der freigegebene Transport.');return c;}
 async function result(response:Response,dispatchId:string):Promise<CommunicationResult|null>{if(response.status!==200){await response.body?.cancel();return null;}if(!response.body)return null;const reader=response.body.getReader();let bytes=0;const chunks:Uint8Array[]=[];try{for(;;){const {value,done}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>16384){await reader.cancel();return null;}chunks.push(value);}}finally{reader.releaseLock();}
  let v;try{v=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{return null;}
  if(!v||v.dispatchId!==dispatchId||!['accepted','delivered','rejected'].includes(v.state)||typeof v.providerId!=='string'||!v.providerId||v.providerId.length>2000||typeof v.evidence!=='string'||!v.evidence||v.evidence.length>4000)return null;return {state:v.state,providerId:v.providerId,evidence:v.evidence};
 }
 return {prepare(account){config(account);},async send(account,entry,attachments,open){const c=config(account),boundary='sf-'+crypto.randomUUID(),encoder=new TextEncoder();
  async function* body(){yield encoder.encode(`--${boundary}\r\nContent-Disposition: form-data; name="envelope"\r\nContent-Type: application/json\r\n\r\n`+JSON.stringify({version:1,dispatchId:entry.id,accountId:account.id,channel:account.value.data.channel,from:account.value.data.address,...entry.value.data,attachments})+'\r\n');
   for(const a of attachments){yield encoder.encode(`--${boundary}\r\nContent-Disposition: form-data; name="${a.id}"; filename="${a.id}.bin"\r\nContent-Type: application/octet-stream\r\n\r\n`);const stream=await open(a.id);try{for await(const chunk of stream)yield chunk;}finally{stream.destroy();}yield encoder.encode('\r\n');}yield encoder.encode(`--${boundary}--\r\n`);
  }
  const response=await request(new URL('dispatches/'+entry.id,c.url),{method:'PUT',headers:{authorization:c.authorization,'idempotency-key':entry.id,'content-type':'multipart/form-data; boundary='+boundary},redirect:'error',signal:AbortSignal.timeout(options.timeoutMs??20000),body:body(),duplex:'half'} as unknown as RequestInit);return result(response,entry.id);
 },async reconcile(account,entry){const c=config(account);return result(await request(new URL('dispatches/'+entry.id,c.url),{headers:{authorization:c.authorization},redirect:'error',signal:AbortSignal.timeout(options.timeoutMs??20000)}),entry.id);}};
}
