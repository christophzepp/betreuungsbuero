// Only the local parent IPC channel can probe this process; no network endpoint or secret is exposed.
export function respondToSupervisor(){
 process.on('message',message=>{if(message&&typeof message==='object'&&'ping' in message&&Number.isSafeInteger(message.ping)&&process.connected)process.send?.({pong:message.ping},undefined,undefined,()=>{ /* A closing parent channel must not crash a draining worker. */ });});
 // The health channel must not keep a fully drained worker alive after shutdown.
 process.channel?.unref();
}
