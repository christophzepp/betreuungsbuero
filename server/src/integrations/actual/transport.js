'use strict';
// The client captures globalThis.fetch on import. Install this restricted transport
// in the disposable worker only. No redirects, no calls to bank or write endpoints.
const dns = require('node:dns');
const http = require('node:http');
const https = require('node:https');
const ip = require('ipaddr.js');
const {fromBinary, toBinary, create, SyncRequestSchema} = require('@actual-app/crdt');

function fail(code) { throw Object.assign(new Error(code), {code}); }
function allowed(address, url) {
  const range = ip.process(address).range();
  const listed = (process.env.ACTUAL_LAN_HOSTS || '').toLowerCase().split(',').map(v=>v.trim()).includes(url.host);
  if (range==='loopback') return listed && ['127.0.0.1','[::1]','localhost'].includes(url.hostname);
  return url.protocol==='https:' && (range==='unicast' || (listed && ['private','uniqueLocal'].includes(range)));
}
function baseURL(input) {
  if (typeof input!=='string' || input.length>1024 || !/^https?:\/\/[^/]/i.test(input) ||
      /[\s\x00-\x1f?#\\@%]/.test(input)) fail('ADDRESS');
  let url;
  try { url = new URL(input); } catch { fail('ADDRESS'); }
  const host = url.hostname.replace(/^\[|\]$/g,'');
  if (url.username || url.password || !/^\/(?:[A-Za-z0-9._~-]+\/)*[A-Za-z0-9._~-]*$/.test(url.pathname)) fail('ADDRESS');
  if (ip.isValid(host) ? !allowed(host,url) : host==='localhost' ? !allowed('127.0.0.1',url) : url.protocol!=='https:') fail('ADDRESS');
  return url.href.replace(/\/$/,'');
}
function request(url, {method,headers,body}) {
  const maxBytes = url.pathname.endsWith('/download-user-file') ? 96*1024*1024 : 32*1024*1024;
  return new Promise((resolve,reject)=>{
    const client=url.protocol==='https:'?https:http;
    const req=client.request(url,{
      method,headers,agent:false,rejectUnauthorized:true,signal:AbortSignal.timeout(30000),
      lookup(host,opts,done) {
        dns.lookup(host,{...opts,all:true},(err,records)=>{
          if(err || !records.length || records.some(r=>!allowed(r.address,url))) return done(new Error('ADDRESS'));
          if(opts.all) return done(null,records);
          done(null,records[0].address,records[0].family);
        });
      }
    },async res=>{
      try {
        if(res.statusCode!==200) fail([401,403].includes(res.statusCode)?'AUTH':'CONNECTION');
        const parts=[]; let size=0;
        for await(const chunk of res) {
          size+=chunk.length;
          if(size>maxBytes) fail('SIZE');
          parts.push(chunk);
        }
        resolve(new Response(Buffer.concat(parts), {headers:{'Content-Type':res.headers['content-type']||'application/octet-stream'}}));
      } catch(error) { res.destroy(); reject(error); }
    });
    req.once('error',reject);
    req.end(body);
  });
}

function readOnlyFetch(config, send=request) {
  const base=baseURL(config.url);
  const scope={};
  async function fetch(url,options={}) {
    try {
      const target = new URL(url);
      if(!target.href.startsWith(base+'/') || target.search || target.hash) fail('ADDRESS');
      const path=target.href.slice(base.length);
      const method=options.method||'GET';
      const headers={'X-ACTUAL-TOKEN':config.token};
      let body;
      if(method==='GET' && ['/account/validate','/sync/list-user-files'].includes(path)) {
        // Authentication and discovery of the one budget granted to this key.
      } else if(scope.fileId && method==='GET' && ['/sync/download-user-file','/sync/get-user-file-info'].includes(path)) {
        if(new Headers(options.headers).get('X-ACTUAL-FILE-ID')!==scope.fileId) fail('SCOPE');
        headers['X-ACTUAL-FILE-ID']=scope.fileId;
      } else if(scope.fileId && method==='POST' && path==='/sync/user-get-key') {
        if(JSON.parse(options.body).fileId!==scope.fileId) fail('SCOPE');
        headers['Content-Type']='application/json';
        body=JSON.stringify({fileId:scope.fileId,token:config.token});
      } else if(scope.fileId && method==='POST' && path==='/sync/sync') {
        const input=fromBinary(SyncRequestSchema,options.body);
        if(input.groupId!==scope.groupId || input.fileId!==scope.fileId || !input.since) fail('SCOPE');
        // Whitelist the four identifiers for a pull. Never forward the original
        // buffer, local migrations, messages or unrecognised protobuf fields.
        const {groupId,fileId,keyId,since}=input;
        body=Buffer.from(toBinary(SyncRequestSchema,create(SyncRequestSchema,{groupId,fileId,keyId,since})));
        headers['Content-Type']='application/actual-sync';
      } else fail('SCOPE');
      const response=await send(target,{method,headers,body});
      if(path==='/sync/get-user-file-info') {
        const file=(await response.clone().json()).data;
        if(!file || file.deleted || file.groupId!==scope.groupId || file.fileId!==scope.fileId) fail('CHANGED');
      }
      if(path==='/sync/sync') scope.received=true;
      return response;
    } catch (e) {
      scope.error ||= ['AUTH','SIZE','ADDRESS','SCOPE','CHANGED'].includes(e.code)?e.code:'CONNECTION';
      throw e;
    }
  }
  return {fetch,scope};
}
module.exports={baseURL,fail,readOnlyFetch};
