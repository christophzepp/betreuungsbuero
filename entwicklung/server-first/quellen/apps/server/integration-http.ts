import type {Express} from 'express';
import {Fault} from '@betreuungsbuero/contracts';
import type {Integrations} from '@betreuungsbuero/application/integrations';
import {integrationCall,integrationOperations,integrationVersion,integrationCase} from '@betreuungsbuero/contracts/integrations';
import {filesContext,type AppContext} from '@betreuungsbuero/http-context';
import {integrationExecute,integrationPermission} from './integration-command.ts';
import {integrationBearer,integrationCondition,integrationFailure,integrationJson,integrationOrigin,integrationProtocol} from './integration-transport.ts';
import {integrationManagement} from './integration-management.ts';
import {integrationMcp} from './integration-mcp.ts';
import {integrationDav} from './integration-dav.ts';
export function integrationRoutes(app:Express,service:Integrations){
 app.options(['/api/v2/integrations/execute','/api/v2/integrations/capabilities','/api/v2/integrations/files/*','/mcp','/dav/v2/*'],(req,res)=>{const origin=req.headers.origin;if(!origin&&req.path.startsWith('/dav/v2/')){res.set('Allow','GET,HEAD,PROPFIND,PUT,OPTIONS').sendStatus(204);return;}if(!origin||!/^https:\/\/[^/?#]+$|^(?:chrome|moz)-extension:\/\/[^/?#]+$/.test(origin)){res.sendStatus(403);return;}res.set({'Access-Control-Allow-Origin':origin,Vary:'Origin','Access-Control-Allow-Methods':'GET,HEAD,POST,PUT,PROPFIND,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type,Accept,If-Match,If-None-Match,Idempotency-Key,X-BB-Integration-Version,MCP-Protocol-Version,Depth'+(req.path.startsWith('/dav/v2/')?',Range,If-Range':''),'Access-Control-Max-Age':'300'}).sendStatus(204);});
 app.all(['/api/v2/integrations/execute','/api/v2/integrations/capabilities'],async(req,res)=>{try{
  res.set({'Cache-Control':'private, no-store','Pragma':'no-cache'});integrationProtocol(req);const bearer=integrationBearer(req);
  await service.withGrant(bearer,async g=>{integrationOrigin(req,res,g);if(!['api','extension','sp-plugin'].includes(g.channel))throw new Fault(403,'WRITE_FORBIDDEN','Zugang für diesen Kanal nicht freigegeben.');
   if(req.path.endsWith('/capabilities')&&req.method==='GET'){res.json({apiVersion:2,integrationVersion,clientPackage:'0.8.0-dev.1',channel:g.channel,scopes:g.scopes,caseIds:g.caseIds,allCases:g.allCases,office:g.office,operations:Object.entries(integrationOperations).filter(([,m])=>!m.scope||g.scopes.includes(m.scope)).map(([name])=>name)});return;}
   if(!req.path.endsWith('/execute')||req.method!=='POST')throw new Fault(405,'METHOD_NOT_ALLOWED','Methode nicht unterstützt.');
   const c=integrationCall(await integrationJson(req));integrationCondition(req,c);res.json(await integrationExecute(res.locals.poc as AppContext,g,c));
  });
 }catch(e){integrationFailure(res,e);}});
 app.put('/api/v2/integrations/files/:scope/:id/:versionId',async(req,res)=>{try{integrationProtocol(req);await service.withGrant(integrationBearer(req),async g=>{integrationOrigin(req,res,g);if(!['api','extension'].includes(g.channel))throw new Fault(403,'WRITE_FORBIDDEN','Dateiupload für diesen Kanal nicht freigegeben.');const ctx=res.locals.poc as AppContext;integrationCase(g,req.params.scope);await integrationPermission(ctx,g,'documents:write','/api/v2/files',true);const result=await filesContext(ctx).upload(g.actor,req.params.scope,req.params.id,req.params.versionId,req);res.json(result);});}catch(e){integrationFailure(res,e);}});
 integrationManagement(app,service);integrationMcp(app,service);integrationDav(app,service);
 // These protocols used whole-blob writes or unversioned credentials. No implicit conversion.
 app.use(['/api/ext','/webdav','/dav','/api/mcp','/oauth'],(_req,res)=>res.status(426).json({code:'CLIENT_VERSION_UNSUPPORTED',message:'Dieser Alt-Client benötigt den Schnittstellenvertrag 1. Zugang und Ausgangsrevision ausdrücklich neu einrichten.',integrationVersion}));
}
