import {fork} from 'node:child_process';

// Playwright signals its entire process group. Keep the fixture/worker/database
// in a separate group so the fixture can close HTTP, worker and pools in order.
const child=fork(new URL('./demo.ts',import.meta.url),[],{detached:process.platform!=='win32',execArgv:['--import','tsx'],stdio:['ignore','inherit','inherit','ipc']});
let stopping=false,ready=false,timer:ReturnType<typeof setTimeout>|undefined;
function stop(){
 if(stopping)return;stopping=true;if(ready)child.send({kind:'stop'});
 timer=setTimeout(()=>{
  console.error('TEST_SERVER_SHUTDOWN_TIMEOUT');process.exitCode=1;
  if(child.pid){if(process.platform==='win32')child.kill('SIGKILL');else process.kill(-child.pid,'SIGKILL');}
 },8000);
}
child.once('message',()=>{ready=true;if(stopping)child.send({kind:'stop'});});
process.once('SIGTERM',stop);process.once('SIGINT',stop);
child.once('error',()=>{console.error('TEST_SERVER_START_FAILED');process.exitCode=1;});
child.once('exit',(code,signal)=>{if(timer)clearTimeout(timer);process.exitCode=process.exitCode||code||(signal?1:0);});
