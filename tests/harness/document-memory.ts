import { documentFiles } from '@betreuungsbuero/persistence/document-files';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID,createHash } from 'node:crypto';
const root=await mkdtemp(join(tmpdir(),'ap09-memory-'));
try {
  const store=await documentFiles(root),chunk=Buffer.alloc(65536,65),count=4096,hash=createHash('sha256');
  for(let n=0;n<count;n++)hash.update(chunk);
  const spec={schemaVersion:1 as const,filename:'256-MiB.bin',bytes:count*chunk.length,sha256:hash.digest('hex'),baseVersionId:null};
  const before=process.memoryUsage();let peak=before.rss,maxBuffers=before.arrayBuffers;
  const sample=()=>{const m=process.memoryUsage();peak=Math.max(peak,m.rss);maxBuffers=Math.max(maxBuffers,m.arrayBuffers);};
  const timer=setInterval(sample,5);const id=randomUUID();
  async function* chunks(){for(let n=0;n<count;n++){sample();yield chunk;}}
  await store.stage(id,spec,chunks());await store.inspect(id,spec);sample();clearInterval(timer);
  console.log(JSON.stringify({bytes:spec.bytes,rssBefore:before.rss,rssPeak:peak,rssGrowth:peak-before.rss,arrayBuffersPeak:maxBuffers,chunkBytes:chunk.length,node:process.version}));
} finally {await rm(root,{recursive:true,force:true});}
