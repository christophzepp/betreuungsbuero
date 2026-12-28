import {readFile} from 'node:fs/promises';

export type ServiceResources={cpuQuotaPercent:number;memoryHighMiB:number;memoryMaxMiB:number;swapMaxMiB:number;tasksMax:number};
const keys=['cpuQuotaPercent','memoryHighMiB','memoryMaxMiB','swapMaxMiB','tasksMax'] as const;
export class ServiceResourceError extends Error {}
function fail(reason:string):never{throw new ServiceResourceError('SERVICE_RESOURCE_'+reason);}
function budget(value:unknown){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==keys.length||keys.some(k=>!Object.hasOwn(value,k)))fail('CONFIG_INVALID');
 const v=value as ServiceResources,bounded=(n:number,min:number,max:number)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
 if(!bounded(v.cpuQuotaPercent,1,10000)||!bounded(v.memoryHighMiB,128,1048576)||!bounded(v.memoryMaxMiB,v.memoryHighMiB,1048576)||!bounded(v.swapMaxMiB,0,1048576)||!bounded(v.tasksMax,16,65536))fail('CONFIG_INVALID');
 return v;
}

export function serviceResources(value:unknown,platform:'linux'|'windows'){
 if(value===undefined)return '';
 if(platform!=='linux')fail('PLATFORM_UNSUPPORTED');
 const v=budget(value);
 return `Environment=BB_SERVICE_LIMITS=${keys.map(k=>v[k]).join(',')}\nCPUAccounting=yes\nMemoryAccounting=yes\nTasksAccounting=yes\nCPUQuota=${v.cpuQuotaPercent}%\nCPUQuotaPeriodSec=100ms\nMemoryHigh=${v.memoryHighMiB}M\nMemoryMax=${v.memoryMaxMiB}M\nMemorySwapMax=${v.swapMaxMiB}M\nTasksMax=${v.tasksMax}\nOOMPolicy=kill\n`;
}

function membership(content:string){
 // A private cgroup namespace can expose the service's own group at the mount root.
 const lines=content.replace(/\n$/,'').split('\n');
 const groups=lines.filter(line=>line.startsWith('0::'));
 if(groups.length!==1||lines.some(line=>!line.startsWith('0::')&&!/^[1-9]\d*:[^:\r\n]+:\/[^\r\n]*$/.test(line)))fail('GROUP_INVALID');
 const path=groups[0].slice(3);
 if(path==='/')return '/sys/fs/cgroup';
 if(!path.startsWith('/')||path.length>4096||path.slice(1).split('/').some(part=>
  !part||part==='.'||part==='..'||!/^(?:[a-zA-Z0-9._@:-]|\\x[0-9a-fA-F]{2})+$/.test(part)))fail('GROUP_INVALID');
 return '/sys/fs/cgroup'+path;
}

function integer(raw:string,reason:string){
 if(!/^(?:0|[1-9][0-9]{0,19})$/.test(raw))fail(reason);
 const value=BigInt(raw);
 if(value>18446744073709551615n)fail(reason);
 return value;
}

// Only the kernel's cgroup files are used at startup. The read port permits synthetic policy tests.
export async function verifyServiceResources(
 value:string|undefined=process.env.BB_SERVICE_LIMITS,
 platform:NodeJS.Platform=process.platform,
 read:(file:string)=>Promise<string>=path=>readFile(path,'utf8')
){
 if(value===undefined)return;
 if(platform!=='linux')fail('PLATFORM_UNSUPPORTED');
 const fields=value.split(',');
 if(fields.length!==keys.length||fields.some(field=>!/^(?:0|[1-9]\d{0,6})$/.test(field)))fail('CONFIG_INVALID');
 const v=budget(Object.fromEntries(keys.map((k,i)=>[k,Number(fields[i])])));
 const load=async(file:string)=>{try{return await read(file);}catch{fail('CONTROLLER_UNAVAILABLE');}};
 const group=membership(await load('/proc/self/cgroup'));
 const limit=async(file:string)=>(await load(group+'/'+file)).replace(/\n$/,'');
 const cpu=(await limit('cpu.max')).split(/[ \t]+/);
 if(cpu.length!==2)fail('CPU_LIMIT');
 const quota=integer(cpu[0],'CPU_LIMIT'),period=integer(cpu[1],'CPU_LIMIT');
 if(!quota||!period||quota*100n>BigInt(v.cpuQuotaPercent)*period)fail('CPU_LIMIT');
 const mib=1048576n,maximum=integer(await limit('memory.max'),'MEMORY_MAX');
 if(!maximum||maximum>BigInt(v.memoryMaxMiB)*mib)fail('MEMORY_MAX');
 const high=await limit('memory.high'),expectedHigh=BigInt(v.memoryHighMiB)*mib;
 if(high!=='max'){
  const threshold=integer(high,'MEMORY_HIGH');
  if(maximum>expectedHigh&&threshold>expectedHigh)fail('MEMORY_HIGH');
 }else if(maximum>expectedHigh)fail('MEMORY_HIGH');
 if(integer(await limit('memory.swap.max'),'SWAP_LIMIT')>BigInt(v.swapMaxMiB)*mib)fail('SWAP_LIMIT');
 const tasks=integer(await limit('pids.max'),'TASKS_LIMIT');
 if(!tasks||tasks>BigInt(v.tasksMax))fail('TASKS_LIMIT');
 if(membership(await load('/proc/self/cgroup'))!==group)fail('GROUP_CHANGED');
}
