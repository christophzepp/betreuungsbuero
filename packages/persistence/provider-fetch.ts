import http from 'node:http';
import https from 'node:https';
import {once} from 'node:events';
import {providerAddresses,providerPrivateTarget} from './provider-network.ts';
// One request, no redirects or hidden retries. DNS answers are checked together and pinned.
export const providerFetch:typeof fetch=async(input,init={})=>{
 if(input instanceof Request)throw Error('PROVIDER_REQUEST_OBJECT_UNSUPPORTED');
 const url=new URL(String(input)),port=Number(url.port||(url.protocol==='https:'?443:80));
 if(!['https:','http:'].includes(url.protocol)||url.username||url.password||url.hash||url.protocol==='http:'&&!providerPrivateTarget(url.hostname,port))throw Error('PROVIDER_TARGET_DENIED');
 const method=String(init.method??'GET').toUpperCase(),headers=new Headers(init.headers);
 if(headers.has('host')||headers.has('connection')||headers.has('transfer-encoding'))throw Error('PROVIDER_HEADERS_DENIED');
 headers.set('accept-encoding','identity');
 const signal=AbortSignal.any([init.signal??new AbortController().signal,AbortSignal.timeout(120000)]);
 const rows=await Promise.race([providerAddresses(url.hostname,port),new Promise<never>((_,reject)=>{if(signal.aborted)reject(Error('PROVIDER_TIMEOUT'));else signal.addEventListener('abort',()=>reject(Error('PROVIDER_TIMEOUT')),{once:true});})]);
 signal.throwIfAborted();
 return new Promise<Response>((resolve,reject)=>{
  const req=(url.protocol==='https:'?https:http).request(url,{method,headers:Object.fromEntries(headers),agent:false,rejectUnauthorized:true,signal,lookup:(_host,options,callback)=>options.all?(callback as any)(null,rows):callback(null,rows[0].address,rows[0].family)},res=>{
   const status=res.statusCode??502;if(status>=300&&status<400){res.destroy();reject(Error('PROVIDER_REDIRECT_DENIED'));return;}
   if(res.headers['content-encoding']&&res.headers['content-encoding']!=='identity'||Number(res.headers['content-length']??0)>32*1024*1024){res.destroy();reject(Error('PROVIDER_RESPONSE_LIMIT'));return;}
   const chunks:Buffer[]=[];let size=0;res.on('data',(chunk:Buffer)=>{size+=chunk.length;if(size>32*1024*1024)res.destroy(Error('PROVIDER_RESPONSE_LIMIT'));else chunks.push(chunk);});
   res.on('error',()=>reject(Error('PROVIDER_UNCONFIRMED')));res.on('aborted',()=>reject(Error('PROVIDER_UNCONFIRMED')));
   res.on('end',()=>{const h=new Headers();for(let i=0;i<res.rawHeaders.length;i+=2)h.append(res.rawHeaders[i],res.rawHeaders[i+1]);resolve(new Response([204,205,304].includes(status)||method==='HEAD'?null:Buffer.concat(chunks),{status,headers:h}));});
  });req.on('error',()=>reject(Error('PROVIDER_UNCONFIRMED')));
  void(async()=>{try{const body=init.body;if(body==null){req.end();return;}if(typeof body==='string'||body instanceof URLSearchParams||body instanceof Uint8Array||body instanceof ArrayBuffer){const b=typeof body==='string'?Buffer.from(body):body instanceof URLSearchParams?Buffer.from(body.toString()):Buffer.from(body as ArrayBuffer);if(b.length>64*1024*1024)throw Error('PROVIDER_BODY_LIMIT');req.end(b);return;}
   const stream=body as unknown as AsyncIterable<Uint8Array>;if(!stream[Symbol.asyncIterator])throw Error('PROVIDER_BODY_UNSUPPORTED');let size=0;for await(const chunk of stream){size+=chunk.byteLength;if(size>64*1024*1024)throw Error('PROVIDER_BODY_LIMIT');if(!req.write(chunk))await once(req,'drain');}req.end();
  }catch{req.destroy(Error('PROVIDER_BODY_UNCONFIRMED'));}})();
 });
};
