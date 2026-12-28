// Exercise the packaged modules and adapter locally without any credentials.
import {spawnSync} from 'node:child_process';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const base=dirname(fileURLToPath(import.meta.url));
for(const line of (await readFile(resolve(base,'SHA256SUMS'),'utf8')).trimEnd().split('\n')){
 const m=/^([a-f0-9]{64})  (.+)$/.exec(line);
 if(!m||m[2].startsWith('/')||m[2].split('/').includes('..')||
  createHash('sha256').update(await readFile(resolve(base,m[2]))).digest('hex')!==m[1])throw Error('RELEASE_CHECKSUM_FAILED');
}
await import('./runtime/ops/server-runtime.js');
await import('./runtime/ops/worker-runtime.js');
const {fintsProcess}=await import('./runtime/packages/persistence/fints-process.js');
const java=process.env.CHECK_JAVA||'/opt/java-21/bin/java',jar=resolve(base,'fints/fints.jar');
const adapter=await fintsProcess({java,jar,productId:'TEST'});
if(!adapter.host('50010517'))throw Error('FINTS_DIRECTORY_MISSING');
const test=spawnSync(java,['-jar',jar],{input:'{"action":"offline-test"}\n',timeout:30000,encoding:'utf8'});
if(test.status!==0||JSON.parse(test.stdout).code!=='unsupported')throw Error('FINTS_PACKAGE_INVALID');
console.log('SERVER_FIRST_BANKING_PACKAGE_OK');
