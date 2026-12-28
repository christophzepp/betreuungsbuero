import {readFile,writeFile} from 'node:fs/promises';import {join} from 'node:path';import {execFile} from 'node:child_process';import {promisify} from 'node:util';import assert from 'node:assert/strict';
const exec=promisify(execFile);
export async function serviceRuntimeProof(root:string,parent:string,env:NodeJS.ProcessEnv){
 const config=join(parent,'service-budget.json'),out=join(parent,'generated-services'),limits={cpuQuotaPercent:200,memoryHighMiB:1024,memoryMaxMiB:1536,swapMaxMiB:0,tasksMax:256};
 const value={platform:'linux',name:'synthetic-office',node:'/usr/bin/node',runtime:'/opt/office/runtime',supervisorConfig:'/var/lib/office/supervisor.json',monitorConfig:'/var/lib/office/monitor.json',monitorMinutes:5,linuxUser:'runner',writableRoots:['/var/lib/office'],serviceResources:limits,monitorResources:{...limits,cpuQuotaPercent:25,memoryHighMiB:256,memoryMaxMiB:512}};
 await writeFile(config,JSON.stringify(value),{mode:0o600,flag:'wx'});const result=JSON.parse((await exec(process.execPath,['ops/services-main.js',config,out],{cwd:root,env})).stdout);assert.equal(result.installed,false);assert.equal(result.activated,false);assert.equal(result.generated.length,3);const app=await readFile(join(out,'synthetic-office.service'),'utf8'),monitor=await readFile(join(out,'synthetic-office-monitor.service'),'utf8');assert.match(app,/CPUQuota=200%\n/);assert.match(app,/MemoryMax=1536M\n/);assert.match(monitor,/CPUQuota=25%\n/);
 assert.match(app,/^Environment=BB_SERVICE_LIMITS=200,1024,1536,0,256$/m);
 assert.match(monitor,/^Environment=BB_SERVICE_LIMITS=25,256,512,0,256$/m);
 for(const entry of ['supervise-main','monitoring-main']){
  await assert.rejects(exec(process.execPath,['ops/'+entry+'.js'],{cwd:root,env:{...env,BB_SERVICE_LIMITS:'invalid'}}),
   (e:any)=>e.code===1&&e.stdout===''&&e.stderr.trim()===(process.platform==='linux'?'SERVICE_RESOURCE_CONFIG_INVALID':'SERVICE_RESOURCE_PLATFORM_UNSUPPORTED'));
 }
 await writeFile(config,JSON.stringify({...value,platform:'windows'}));await assert.rejects(exec(process.execPath,['ops/services-main.js',config,join(parent,'rejected-services')],{cwd:root,env}));return {compiledOnly:true,linuxServiceAndMonitorBudgets:true,invalidStartupLimitsRejected:true,windowsUnsupportedBudgetsRejected:true,installed:false,activated:false};
}
