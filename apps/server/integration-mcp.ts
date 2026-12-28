import {openapi} from '@betreuungsbuero/contracts/openapi';
import type {Express} from 'express';
import type {Integrations} from '@betreuungsbuero/application/integrations';
import type {AppContext} from '@betreuungsbuero/http-context';
import {Fault} from '@betreuungsbuero/contracts';
import {integrationCall,integrationOperations} from '@betreuungsbuero/contracts/integrations';
import {integrationExecute} from './integration-command.ts';
import {integrationBearer,integrationFailure,integrationJson,integrationOrigin} from './integration-transport.ts';
const protocol='2025-06-18';
function toolSchema(scopes:string[],write:boolean){
 const oneOf=openapi.components.schemas.IntegrationCall.oneOf.filter((branch:any)=>{const op=branch.properties.operation.const as keyof typeof integrationOperations,meta=integrationOperations[op];return meta.write===write&&!['files.reserve','files.finalize'].includes(op)&&(meta.scope?scopes.includes(meta.scope):scopes.some(s=>s.endsWith(':write')));});
 if(!oneOf.length)return null;const definitions:Record<string,unknown>={};
 function collect(v:unknown){if(!v||typeof v!=='object')return;for(const [key,value] of Object.entries(v)){if(key==='$ref'&&typeof value==='string'){const name=value.split('/').at(-1)!;if(!Object.hasOwn(definitions,name)){const schema=(openapi.components.schemas as Record<string,unknown>)[name];if(!schema)throw Error('MCP_SCHEMA_REFERENCE');definitions[name]=schema;collect(schema);}}else collect(value);}}
 collect(oneOf);return JSON.parse(JSON.stringify({type:'object',oneOf,$defs:definitions}).replaceAll('#/components/schemas/','#/$defs/'));
}
export function integrationMcp(app:Express,service:Integrations){app.all('/mcp',async(req,res)=>{try{
 const bearer=integrationBearer(req);await service.withGrant(bearer,async g=>{integrationOrigin(req,res,g);if(g.channel!=='mcp')throw new Fault(403,'WRITE_FORBIDDEN','MCP-Zugang erforderlich.');if(req.method!=='POST'){res.set('Allow','POST');throw new Fault(405,'METHOD_NOT_ALLOWED','MCP verwendet hier POST ohne Sitzungszustand.');}
 if(!req.headers.accept?.includes('application/json')||!req.headers.accept.includes('text/event-stream'))throw new Fault(422,'INVALID_INPUT','MCP-Accept-Header prüfen.');
 const message=await integrationJson(req);if(!message||typeof message!=='object'||Array.isArray(message))throw new Fault(422,'INVALID_INPUT','Einzelne JSON-RPC-Nachricht erforderlich.');const m=message as Record<string,any>;
 if(m.jsonrpc!=='2.0'||typeof m.method!=='string'||Object.keys(m).some(k=>!['jsonrpc','id','method','params'].includes(k))||m.id!==undefined&&typeof m.id!=='string'&&!(typeof m.id==='number'&&Number.isSafeInteger(m.id)))throw new Fault(422,'INVALID_INPUT','JSON-RPC-Nachricht prüfen.');
 if(m.method!=='initialize'&&req.headers['mcp-protocol-version']!==protocol){res.status(400).json({jsonrpc:'2.0',id:m.id??null,error:{code:-32600,message:'MCP-Protokollversion 2025-06-18 erforderlich.'}});return;}
 if(m.id===undefined){if(m.method!=='notifications/initialized'&&m.method!=='notifications/cancelled')throw new Fault(422,'INVALID_INPUT','Unbekannte MCP-Benachrichtigung.');res.sendStatus(202);return;}
 const reply=(result:unknown)=>res.json({jsonrpc:'2.0',id:m.id,result});
 if(m.method==='initialize'){if(typeof m.params?.protocolVersion!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(m.params.protocolVersion)||!m.params.capabilities||typeof m.params.capabilities!=='object'||Array.isArray(m.params.capabilities)||typeof m.params.clientInfo?.name!=='string'||typeof m.params.clientInfo?.version!=='string')throw new Fault(422,'INVALID_INPUT','MCP-Initialisierung prüfen.');reply({protocolVersion:protocol,capabilities:{tools:{listChanged:false}},serverInfo:{name:'betreuungsbuero',version:'0.8.0-dev.1'},instructions:'Schreibvorschläge benötigen die Bestätigung der angemeldeten Person im Büroserver. Keine automatische Bestätigung.'});return;}
 if(m.method==='ping'){reply({});return;}
 if(m.method==='tools/list'){const read=toolSchema(g.scopes,false),write=toolSchema(g.scopes,true);reply({tools:[...(read?[{name:'bb_read',description:'Berechtigte Daten über einen versionierten Leservertrag lesen.',inputSchema:read,annotations:{readOnlyHint:true}}]:[]),...(write?[{name:'bb_propose',description:'Änderung mit Ausgangsrevision und stabiler Vorgangskennung zur menschlichen Prüfung vorlegen.',inputSchema:write,annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true}}]:[])]});return;}
 if(m.method!=='tools/call'){res.json({jsonrpc:'2.0',id:m.id,error:{code:-32601,message:'Methode nicht unterstützt.'}});return;}
 try{const c=integrationCall(m.params?.arguments),write=integrationOperations[c.operation].write;let result:unknown;
  if(m.params?.name==='bb_read'&&!write)result=await integrationExecute(res.locals.poc as AppContext,g,c);
  else if(m.params?.name==='bb_propose'&&write){await integrationExecute(res.locals.poc as AppContext,g,c,true);const p=await service.propose(bearer,c.input.mutationId,c);result={status:p.receipt?'committed':'approval_required',proposalId:p.id,expiresAt:p.expires_at,reviewUrl:(res.locals.poc as AppContext).origin+'/integrationen/vorschlaege/'+p.id,...(p.receipt?{receipt:p.receipt}:{})};}
  else throw new Fault(403,'WRITE_FORBIDDEN','Dieses Werkzeug kann die angeforderte Operation nicht ausführen.');
  reply({content:[{type:'text',text:JSON.stringify(result)}],isError:false});
 }catch(e){reply({content:[{type:'text',text:JSON.stringify({code:e instanceof Fault?e.code:'RESULT_UNCONFIRMED',message:e instanceof Fault?e.message:'Ergebnis unbestätigt; Vorgangskennung beibehalten.'})}],isError:true});}
 });
 }catch(e){integrationFailure(res,e);}});}
