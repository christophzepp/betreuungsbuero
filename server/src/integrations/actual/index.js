'use strict';
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {fork}=require('node:child_process');
const {fail}=require('./transport');

let running=0;
async function read(config,month,today,signal) {
  if(running>=2) fail('BUSY');
  running++;
  let dir;
  try {
    dir=await fs.mkdtemp(path.join(os.tmpdir(),'bb-actual-'));
    const env={};
    for(const k of ['ACTUAL_LAN_HOSTS','NODE_EXTRA_CA_CERTS','SystemRoot','TZ','LANG']) {
      if(process.env[k]) env[k]=process.env[k];
    }
    const reply=await new Promise((resolve,reject)=>{
      if(signal?.aborted) return reject(new Error('aborted'));
      const child=fork(path.join(__dirname,'worker.js'),[],{
        cwd:dir,env,execArgv:['--max-old-space-size=384'],stdio:['ignore','ignore','ignore','ipc']
      });
      const stop=()=>child.kill('SIGKILL');
      const timer=setTimeout(stop,60000);
      signal?.addEventListener('abort',stop,{once:true});
      let result;
      child.once('message',v=>{result=v;});
      child.once('error',()=>{if(child.pid) stop();});
      function finish(code) {
        clearTimeout(timer);
        signal?.removeEventListener('abort',stop);
        if(code===0 && result) resolve(result);
        else reject(Object.assign(new Error('worker'),{code:'CONNECTION'}));
      }
      child.once('close',finish);
      // Secrets only travel through the private IPC channel, never CLI or environment.
      child.send({config,month,today},err=>{if(err) stop();});
    });
    if(reply.error) fail(reply.error);
    return reply.data;
  } finally {
    try { if(dir) await fs.rm(dir,{recursive:true,force:true,maxRetries:4}); }
    finally { running--; }
  }
}
module.exports={read};
