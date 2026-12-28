import {test} from 'node:test';
import assert from 'node:assert/strict';
import {serviceFiles,type ServiceInstallation} from '../ops/supervision/service-files.ts';
const config:ServiceInstallation={platform:'linux',name:'betreuungsbuero',node:'/usr/bin/node',runtime:'/opt/Buero Programm/runtime',supervisorConfig:'/etc/buero/private/supervisor.json',monitorConfig:'/etc/buero/private/monitor.json',monitorMinutes:5,linuxUser:'buero',writableRoots:['/var/lib/buero','/mnt/buero backup']};
test('AP11/AP28 generated service commands preserve literal paths and reject injected directives or privileged accounts',()=>{
 const files=serviceFiles(config);assert.match(files['betreuungsbuero.service'],/ExecStart="\/usr\/bin\/node" "\/opt\/Buero Programm\/runtime\/ops\/supervise-main.js"/);assert.match(files['betreuungsbuero.service'],/ReadWritePaths="\/var\/lib\/buero" "\/mnt\/buero backup"/);
 assert.match(files['betreuungsbuero.service'],/\nWorkingDirectory=\/opt\/Buero Programm\/runtime\n/);
 for(const value of ['/opt/x\nExecStart=evil','/opt/%h','/opt/$HOME','/opt/../etc','/'])assert.throws(()=>serviceFiles({...config,runtime:value}),/PATH_INVALID/);
 assert.throws(()=>serviceFiles({...config,linuxUser:'root'}),/ACCOUNT_INVALID/);assert.throws(()=>serviceFiles({...config,name:'../service'}),/CONFIG_INVALID/);
 const windows=serviceFiles({...config,platform:'windows',node:'C:\\Program Files\\nodejs\\node.exe',runtime:'C:\\Buero & Test\\runtime',supervisorConfig:'C:\\Buero\\private\\supervisor.json',monitorConfig:'C:\\Buero\\private\\monitor.json',writableRoots:['C:\\Buero\\data']});
 assert.match(windows['betreuungsbuero.xml'],/Buero &amp; Test/);assert.match(windows['betreuungsbuero.xml'],/S-1-5-19/);assert.doesNotMatch(windows['betreuungsbuero.xml'],/powershell|cmd.exe|S-1-5-18/);assert.throws(()=>serviceFiles({...config,platform:'windows'}),/PATH_INVALID/);
});
