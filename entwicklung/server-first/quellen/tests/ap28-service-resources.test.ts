import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {verifyServiceResources} from '../ops/supervision/service-resources.ts';
import {test} from 'node:test';import assert from 'node:assert/strict';import {serviceFiles,type ServiceInstallation} from '../ops/supervision/service-files.ts';
const config:ServiceInstallation={platform:'linux',name:'synthetic-office',node:'/usr/bin/node',runtime:'/opt/office/runtime',supervisorConfig:'/var/lib/office/supervisor.json',monitorConfig:'/var/lib/office/monitor.json',monitorMinutes:5,linuxUser:'runner',writableRoots:['/var/lib/office']};
const limits={cpuQuotaPercent:200,memoryHighMiB:1024,memoryMaxMiB:1536,swapMaxMiB:0,tasksMax:256};
test('AP11/AP28 explicit Linux service budgets constrain child-process groups and keep monitor budgets separate',()=>{
 const files=serviceFiles({...config,serviceResources:limits,monitorResources:{...limits,cpuQuotaPercent:25,memoryHighMiB:256,memoryMaxMiB:512,tasksMax:64}});assert.match(files['synthetic-office.service'],/CPUQuota=200%\n/);assert.match(files['synthetic-office.service'],/MemoryHigh=1024M\nMemoryMax=1536M\nMemorySwapMax=0M\nTasksMax=256\nOOMPolicy=kill\n/);assert.match(files['synthetic-office-monitor.service'],/CPUQuota=25%\n/);assert.match(files['synthetic-office-monitor.service'],/MemoryMax=512M\n/);assert.doesNotMatch(files['synthetic-office-monitor.timer'],/MemoryMax|CPUQuota/);assert.doesNotMatch(serviceFiles(config)['synthetic-office.service'],/MemoryMax|CPUQuota/);assert.doesNotMatch(serviceFiles({...config,serviceResources:limits})['synthetic-office-monitor.service'],/MemoryMax|CPUQuota/);
});
test('AP11/AP28 invalid or unsupported service budgets are rejected instead of silently dropping constraints',()=>{
 for(const value of [null,[],{}, {...limits,unknown:1},{...limits,memoryMaxMiB:512},{...limits,swapMaxMiB:-1},{...limits,tasksMax:1},{...limits,cpuQuotaPercent:0},{...limits,cpuQuotaPercent:Infinity},{...limits,cpuQuotaPercent:'100%\nExecStart=evil'},{...limits,memoryHighMiB:1024.5}])assert.throws(()=>serviceFiles({...config,serviceResources:value as never}),/RESOURCE_CONFIG_INVALID/);
 assert.throws(()=>serviceFiles({...config,monitorResources:{...limits,tasksMax:NaN}}),/RESOURCE_CONFIG_INVALID/);assert.throws(()=>serviceFiles({...config,platform:'windows',serviceResources:limits}),/RESOURCE_PLATFORM_UNSUPPORTED/);
});

const encoded='200,1024,1536,0,256';
const base={'cpu.max':'200000 100000','memory.high':'1073741824','memory.max':'1610612736','memory.swap.max':'0','pids.max':'256'};
type Controller=keyof typeof base;
function simulation(group='0::/',changes:Partial<Record<Controller,string>>={}){
 const limits={...base,...changes};
 return async(path:string)=>{
  if(path==='/proc/self/cgroup')return group+'\n';
  const prefix='/sys/fs/cgroup'+(group==='0::/'?'':group.split('0::').at(-1))+'/';
  if(!path.startsWith(prefix)||!Object.hasOwn(limits,path.slice(prefix.length)))throw Error('UNEXPECTED_READ');
  return limits[path.slice(prefix.length) as Controller]+'\n';
 };
}
test('AP11/AP28 launcher expectations stay bound to the individual service budgets',async()=>{
 const files=serviceFiles({...config,serviceResources:limits,monitorResources:{...limits,cpuQuotaPercent:25,memoryHighMiB:256,memoryMaxMiB:512,tasksMax:64}});
 assert.match(files['synthetic-office.service'],/^Environment=BB_SERVICE_LIMITS=200,1024,1536,0,256$/m);
 assert.match(files['synthetic-office-monitor.service'],/^Environment=BB_SERVICE_LIMITS=25,256,512,0,64$/m);
 assert.doesNotMatch(files['synthetic-office-monitor.timer'],/BB_SERVICE_LIMITS/);
 assert.doesNotMatch(serviceFiles(config)['synthetic-office.service'],/BB_SERVICE_LIMITS/);
 const verify=(budget:string)=>verifyServiceResources(budget,'linux',simulation());
 for(const wrong of ['',encoded+',',encoded+' ',encoded+'\n','0200,1024,1536,0,256','100,1536,1024,0,256','0,1024,1536,0,256','1.0,1024,1536,0,256','1,1024,1536,0,256,1'])
  await assert.rejects(verify(wrong),/CONFIG_INVALID/);
 await assert.rejects(verifyServiceResources(encoded,'win32',simulation()),/PLATFORM_UNSUPPORTED/);
});
test('AP11/AP28 verify the actual v2 membership before launch, including a private namespace root',async()=>{
 const verify=(group:string)=>verifyServiceResources(encoded,'linux',simulation(group));
 for(const path of ['0::/','0::/system.slice/office.service','8:net_cls:/\n0::/system.slice/office@2.service','0::/user.slice/user-1000.slice/user@1000.service/app.slice/bb\\x2d1.service'])await verify(path);
 for(const invalid of ['','0::','1:cpu:/','0::relative','0::/x\n0::/y','0::/x/../y','0::/./x','0:://x','0::/x/','0::/x (deleted)','0::/x\r','0::/x\\other','0::/x\nmalformed'])
  await assert.rejects(verify(invalid),/GROUP_INVALID/);
 let reads=0;
 await assert.rejects(verifyServiceResources(encoded,'linux',async path=>path==='/proc/self/cgroup'&&reads++?'0::/changed':simulation()(path)),/GROUP_CHANGED/);
 for(const file of ['/proc/self/cgroup',...Object.keys(base).map(k=>'/sys/fs/cgroup/'+k)]){
  await assert.rejects(verifyServiceResources(encoded,'linux',async path=>{
   if(path===file)throw Error('PRIVATE_FILE_DETAIL');
   return simulation()(path);
  }),{message:'SERVICE_RESOURCE_CONTROLLER_UNAVAILABLE'});
 }
});
test('AP11/AP28 effective limits reject unrestricted, malformed and even slightly oversized controls',async()=>{
 const verify=(v:Partial<Record<Controller,string>>)=>verifyServiceResources(encoded,'linux',simulation('0::/',v));
 await verify({'cpu.max':'100000 50000','memory.max':'1073741824','memory.high':'max','pids.max':'96'});
 await verify({'cpu.max':'100000 90000','memory.max':'1073741823','memory.high':'1073741825'});
 for(const [key,reason,invalid] of [
  ['cpu.max','CPU_LIMIT',['max 100000','200001 100000','1 0','0 100000','1000','1000 1000 2','1e3 1000','-1 100000']],
  ['memory.high','MEMORY_HIGH',['max','1073741825','1024M']],
  ['memory.max','MEMORY_MAX',['max','0','1610612737','9223372036854775807']],
  ['memory.swap.max','SWAP_LIMIT',['max','-1','1']],
  ['pids.max','TASKS_LIMIT',['max','0','257','100.0','1\n0','0x10']],
 ] as const){
  for(const raw of invalid)await assert.rejects(verify({[key]:raw}),new RegExp('SERVICE_RESOURCE_'+reason));
 }
 await assert.rejects(verify({'memory.max':'1073741824','memory.high':'garbage'}),/MEMORY_HIGH/);
});
test('AP11/AP28 both entry points stop on an invalid service budget before opening configuration',async()=>{
 for(const entry of ['supervise-main','monitoring-main']){
  await assert.rejects(promisify(execFile)(process.execPath,['--import','tsx',`ops/${entry}.ts`],
   {env:{...process.env,BB_SERVICE_LIMITS:'invalid'}}),(e:any)=>
   e.code===1&&e.stdout===''&&e.stderr.trim()===(process.platform==='linux'?'SERVICE_RESOURCE_CONFIG_INVALID':'SERVICE_RESOURCE_PLATFORM_UNSUPPORTED'));
 }
});
