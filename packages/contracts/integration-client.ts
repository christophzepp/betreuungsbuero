import {integrationCall,integrationOperations,integrationVersion,type IntegrationCall} from './integrations.ts';
// Shared by extension and Super Productivity adapters. No hidden write retry or rebase.
export function integrationClient(base:string,bearer:string,request:typeof fetch=fetch){
 const root=new URL(base);if(root.protocol!=='https:'||root.username||root.password||root.search||root.hash||root.pathname!=='/')throw Error('INTEGRATION_SERVER_ORIGIN');
 const pending=new Map<string,IntegrationCall>();
 async function call(raw:unknown){const c=integrationCall(raw),write=integrationOperations[c.operation].write,key=c.input.mutationId??c.input.versionId;
  if(write){if(typeof key!=='string')throw Error('INTEGRATION_MUTATION_REQUIRED');const old=pending.get(key);if(old&&JSON.stringify(old)!==JSON.stringify(c))throw Error('INTEGRATION_PENDING_DIFFERENT');pending.set(key,structuredClone(c));}
  const headers:Record<string,string>={Authorization:'Bearer '+bearer,'Content-Type':'application/json','X-BB-Integration-Version':integrationVersion};if(write&&c.input.expectedRevision!==undefined){headers['If-Match']='"'+c.input.expectedRevision+'"';headers['Idempotency-Key']=key;}
  const response=await request(new URL('/api/v2/integrations/execute',root),{method:'POST',headers,body:JSON.stringify(c),redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(120000)});const body=await response.json();
  if(!response.ok)throw Object.assign(Error(typeof body.message==='string'?body.message:'Schnittstellenanfrage nicht bestätigt.'),{status:response.status,code:body.code});
  if(write&&!['files.reserve','files.finalize'].includes(c.operation)&&(body.status!=='committed'||body.mutationId!==key||!Number.isSafeInteger(body.revision)))throw Error('INTEGRATION_RECEIPT_UNCONFIRMED');if(write&&['files.reserve','files.finalize'].includes(c.operation)&&(body.versionId!==key||body.id!==c.input.id||body.scope!==c.input.scope||!['staged','available'].includes(body.state)||c.operation==='files.finalize'&&(body.state!=='available'||body.receipt?.status!=='committed')))throw Error('INTEGRATION_RECEIPT_UNCONFIRMED');if(write)pending.delete(key);return body;
 }
 return {call,pending:()=>[...pending.values()].map(v=>structuredClone(v)),retry:(id:string)=>{const c=pending.get(id);if(!c)throw Error('INTEGRATION_PENDING_MISSING');return call(c);},
  capabilities:async()=>{const r=await request(new URL('/api/v2/integrations/capabilities',root),{headers:{Authorization:'Bearer '+bearer,'X-BB-Integration-Version':integrationVersion},credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('INTEGRATION_HANDSHAKE_FAILED');const v=await r.json();if(v.integrationVersion!==integrationVersion||v.apiVersion!==2)throw Error('INTEGRATION_VERSION_MISMATCH');return v;},
 };
}
export function extensionClient(...args:Parameters<typeof integrationClient>){const client=integrationClient(...args);return {...client,cases:(filters:Record<string,string>={})=>client.call({operation:'cases.list',input:filters}),caseSection:(caseId:string,section:string)=>client.call({operation:'care.read',input:{caseId,section}})};}
export function spPluginClient(...args:Parameters<typeof integrationClient>){const client=integrationClient(...args);return {...client,tasks:(query:Record<string,string>)=>client.call({operation:'schedule.read',input:{...query,kind:'task'}}),saveTask:(command:Record<string,unknown>)=>client.call({operation:'schedule.change',input:command})};}
