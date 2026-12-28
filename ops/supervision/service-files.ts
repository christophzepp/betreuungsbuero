import {serviceResources,type ServiceResources} from './service-resources.ts';
import {posix,win32} from 'node:path';
export type ServiceInstallation={platform:'linux'|'windows';name:string;node:string;runtime:string;supervisorConfig:string;monitorConfig:string;monitorMinutes:number;linuxUser?:string;writableRoots:string[];serviceResources?:ServiceResources;monitorResources?:ServiceResources};
const xml=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
function absolute(value:string,windows:boolean){
 const syntax=windows?win32:posix;
 // Keep generated service-manager commands literal; control/expansion characters are not accepted.
 if(typeof value!=='string'||value.trim()!==value||!windows&&value.includes('\\')||!syntax.isAbsolute(value)||windows&&!/^[a-zA-Z]:[\\/]/.test(value)||value.length>2000||/[\x00-\x1f\x7f"%$`!]/.test(value)||value.split(/[\\/]/).some(p=>p==='..')||syntax.normalize(value)===syntax.parse(value).root)throw Error('SERVICE_PATH_INVALID');
 return value;
}
export function serviceFiles(config:ServiceInstallation):Record<string,string>{
 if(!config||!['linux','windows'].includes(config.platform)||!/^[a-z][a-z0-9-]{0,39}$/.test(config.name)||!Number.isInteger(config.monitorMinutes)||config.monitorMinutes<1||config.monitorMinutes>1440||!Array.isArray(config.writableRoots)||!config.writableRoots.length||config.writableRoots.length>20)throw Error('SERVICE_CONFIG_INVALID');
 const serviceBudget=serviceResources(config.serviceResources,config.platform),monitorBudget=serviceResources(config.monitorResources,config.platform);
 const windows=config.platform==='windows',syntax=windows?win32:posix;
 for(const value of [config.node,config.runtime,config.supervisorConfig,config.monitorConfig,...config.writableRoots])absolute(value,windows);
 if([config.node,config.supervisorConfig,config.monitorConfig].some(value=>/[\\/]$/.test(value)))throw Error('SERVICE_PATH_INVALID');
 const quote=(s:string)=>'"'+s.replaceAll('\\','\\\\')+'"';
 if(!windows){
  if(!config.linuxUser||!/^[a-z_][a-z0-9_-]{0,31}$/.test(config.linuxUser)||config.linuxUser==='root')throw Error('SERVICE_ACCOUNT_INVALID');
  const hardening=`User=${config.linuxUser}\nGroup=${config.linuxUser}\nWorkingDirectory=${config.runtime}\nUMask=0077\nNoNewPrivileges=true\nProtectSystem=strict\nProtectHome=read-only\nPrivateTmp=true\nReadWritePaths=${config.writableRoots.map(quote).join(' ')}\n`;
  return {
   [config.name+'.service']:`[Unit]\nDescription=Betreuungsbuero supervised application\nAfter=network-online.target\nWants=network-online.target\nStartLimitIntervalSec=300\nStartLimitBurst=5\n\n[Service]\nType=simple\n${hardening}${serviceBudget}ExecStart=${quote(config.node)} ${quote(syntax.join(config.runtime,'ops','supervise-main.js'))} ${quote(config.supervisorConfig)}\nRestart=on-failure\nRestartSec=15\nTimeoutStopSec=135\nKillMode=mixed\n\n[Install]\nWantedBy=multi-user.target\n`,
   [config.name+'-monitor.service']:`[Unit]\nDescription=Betreuungsbuero backup and service verification\nAfter=${config.name}.service\n\n[Service]\nType=oneshot\n${hardening}${monitorBudget}ExecStart=${quote(config.node)} ${quote(syntax.join(config.runtime,'ops','monitoring-main.js'))} ${quote(config.monitorConfig)}\nTimeoutStartSec=1h\n`,
   [config.name+'-monitor.timer']:`[Unit]\nDescription=Betreuungsbuero protection check schedule\n\n[Timer]\nOnBootSec=2min\nOnUnitInactiveSec=${config.monitorMinutes}min\nUnit=${config.name}-monitor.service\n\n[Install]\nWantedBy=timers.target\n`,
  };
 }
 // Task Scheduler launches Node directly. No shell, password or privileged SYSTEM identity is embedded.
 const task=(entry:string,path:string,monitor:boolean)=>`<?xml version="1.0" encoding="UTF-8"?>\n<Task version="1.4" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task"><RegistrationInfo><Description>Betreuungsbuero ${monitor?'protection verification':'supervised application'}</Description></RegistrationInfo><Triggers><BootTrigger>${monitor?`<Repetition><Interval>PT${config.monitorMinutes}M</Interval><StopAtDurationEnd>false</StopAtDurationEnd></Repetition>`:''}<Enabled>true</Enabled><Delay>PT2M</Delay></BootTrigger></Triggers><Principals><Principal id="Service"><UserId>S-1-5-19</UserId><LogonType>ServiceAccount</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals><Settings><MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy><DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries><StopIfGoingOnBatteries>false</StopIfGoingOnBatteries><AllowHardTerminate>true</AllowHardTerminate><StartWhenAvailable>true</StartWhenAvailable><Enabled>true</Enabled><ExecutionTimeLimit>${monitor?'PT1H':'PT0S'}</ExecutionTimeLimit>${monitor?'':'<RestartOnFailure><Interval>PT1M</Interval><Count>5</Count></RestartOnFailure>'}</Settings><Actions Context="Service"><Exec><Command>${xml(config.node)}</Command><Arguments>${xml('"'+syntax.join(config.runtime,'ops',entry)+'" "'+path+'"')}</Arguments><WorkingDirectory>${xml(config.runtime)}</WorkingDirectory></Exec></Actions></Task>\n`;
 return {[config.name+'.xml']:task('supervise-main.js',config.supervisorConfig,false),[config.name+'-monitor.xml']:task('monitoring-main.js',config.monitorConfig,true)};
}
