import {properties,requestedProperties,type Selection} from './dav-properties.ts';
import type {Express,Request,Response} from 'express';
import {pipeline} from 'node:stream/promises';
import type {Readable} from 'node:stream';
import type {Integrations} from '@betreuungsbuero/application/integrations';
import {Fault} from '@betreuungsbuero/contracts';
import {integrationCase} from '@betreuungsbuero/contracts/integrations';
import {filesContext,type AppContext} from '@betreuungsbuero/http-context';
import {fileId,fileScope,type FileEntry} from '@betreuungsbuero/contracts/files';
import {integrationPermission} from './integration-command.ts';
import {integrationBearer,integrationFailure,integrationOrigin} from './integration-transport.ts';
const methods='GET,HEAD,PROPFIND,PUT,OPTIONS';
const folderMethods='PROPFIND,OPTIONS';
async function checkProbe(req:Request,folder:boolean){
 if(req.headers.depth!=='0'&&!(folder&&req.headers.depth==='1'))
  throw new Fault(422,'INVALID_INPUT','Depth 0 oder für Ordner auch 1 erforderlich.');
 const oversized=()=>new Fault(413,'BODY_TOO_LARGE','Anfrage zu groß.');
 if(Number(req.headers['content-length']??0)>4096)throw oversized();
 const chunks:Buffer[]=[];
 let bytes=0;
 for await(const chunk of req){bytes+=chunk.length;if(bytes>4096)throw oversized();chunks.push(chunk);}
 return requestedProperties(Buffer.concat(chunks));
}
async function children(files:ReturnType<typeof filesContext>,actor:string,scope:string,parent:string,href:string,selection:Selection){
 let after='',revision:number|undefined;
 const rows:string[]=[];
 for(let page=0;page<10;page++){
  const result=await files.read(actor,scope,after,'','',parent,true);
  if(revision!==undefined&&revision!==result.revision)
   throw new Fault(412,'DOCUMENT_CONFLICT','Ordner wurde inzwischen geändert. Bitte neu laden.');
  revision=result.revision;
  for(const item of result.entries){
   const folder=item.value.kind==='folder';
   if(item.deleted||item.scope!==scope||item.value.parentId!==parent||!folder&&!item.head)continue;
   rows.push(properties(selection,href+fileId(item.id)+(folder?'/':''),item));
  }
  if(!result.next)return rows.join('');
  after=result.next;
 }
 throw new Fault(422,'INVALID_INPUT','Zu großer Ordner. Bitte Unterordner in der Fallakte verwenden.');
}
// A client may resume one contiguous slice of a verified immutable version.
// Ignore unsupported range units, multipart requests and malformed syntax.
function requestedBytes(range:string|undefined,size:number) {
 const match=/^bytes=(\d*)-(\d*)$/i.exec(range?.trim()??'');
 if(!match||(!match[1]&&!match[2]))return;
 const [left,right]=[Number(match[1]),Number(match[2])];
 const start=match[1]?left:Math.max(0,size-right);
 const end=match[1]&&match[2]?Math.min(right,size-1):size-1;
 if(match[1]&&match[2]&&right<left)return;
 if(start>=size||end<start)return null;
 return {start,end};
}

async function serveVersion(req:Request,res:Response,stream:Readable,size:number,name:string,etag:string){
 try {
  res.set('Accept-Ranges','bytes');
  // A read of an older version must never accidentally return the new tail.
  const match=req.headers['if-match'];
  if(match!==undefined&&match.trim()!=='*'&&!match.split(',').some(t=>t.trim()===etag)){
   res.status(412).end();return;
  }
  const none=req.headers['if-none-match'];
  if(none!==undefined&&(none.trim()==='*'||none.split(',').some(t=>t.trim().replace(/^W\//,'')===etag))){
   res.status(304).end();return;
  }
  const guard=req.headers['if-range'];
  const part=req.method==='GET'&&(guard===undefined||guard===etag)?requestedBytes(req.headers.range,size):undefined;
  if(part===null){res.status(416).set('Content-Range','bytes */'+size).end();return;}
  if(part)res.status(206).set('Content-Range','bytes '+part.start+'-'+part.end+'/'+size);
  res.set({'Content-Type':'application/octet-stream','Content-Length':String(part?part.end-part.start+1:size),
   'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(name)});
  if(req.method==='HEAD'){res.end();return;}
  if(!part){await pipeline(stream,res);return;}
  // Keep the already checked file handle. Reopening its path would lose the integrity guarantee.
  const {start,end}=part;
  await pipeline(stream,async function* slice(source){
   let offset=0;
   for await(const chunk of source){
    const data=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);
    const next=offset+data.length;
    if(next>start)yield data.subarray(Math.max(0,start-offset),end-offset+1);
    offset=next;
    if(offset>end)return;
   }
   throw Error('DAV_INCOMPLETE_VERSION');
  },res);
 }finally{stream.destroy();}
}
export function integrationDav(app:Express,service:Integrations){
 app.all(['/dav/v2/:scope','/dav/v2/:scope/:id','/dav/v2/:scope/:id/*'],async(req,res)=>{try{
 res.set('Cache-Control','private, no-store');
 await service.withGrant(integrationBearer(req),async g=>{
  integrationOrigin(req,res,g);
  if(req.headers.origin)res.set('Access-Control-Expose-Headers','ETag,X-BB-Integration-Version,Accept-Ranges,Content-Range');
  if(g.channel!=='webdav')throw new Fault(403,'WRITE_FORBIDDEN','WebDAV-Zugang erforderlich.');
  const ctx=res.locals.poc as AppContext,scope=fileScope(req.params.scope),write=req.method==='PUT';
  integrationCase(g,scope);
  await integrationPermission(ctx,g,write?'documents:write':'documents:read','/api/v2/files',write);
  const files=filesContext(ctx),trail=req.path.replace(/\/$/,'').split('/').slice(4).map(fileId);
  if(trail.length>32)throw new Fault(422,'INVALID_INPUT','Ordnerpfad zu lang.');
  let entry:FileEntry|undefined;
  const missing=()=>new Fault(404,'NOT_FOUND','Datei nicht verfügbar.');
  for(let i=0;i<trail.length;i++){
   entry=await files.entry(g.actor,scope,trail[i],write&&i===trail.length-1,req.method==='PROPFIND'&&i===trail.length-1);
   if(entry.deleted||i<trail.length-1&&entry.value.kind!=='folder'||i>0&&entry.value.parentId!==trail[i-1])throw missing();
  }
  const folder=!entry||entry.value.kind==='folder',id=entry?.id||'';
  if(!folder&&req.path.endsWith('/'))throw missing();
  res.set('Allow',folder?folderMethods:methods);
  if(!folder)res.set('ETag','"'+(entry?.head||'empty')+'"');
  if(req.method==='PROPFIND'){
   const selection=await checkProbe(req,folder);
   if(!entry)await files.read(g.actor,scope,'','','','');
   const href='/dav/v2/'+[scope,...trail].join('/')+(folder?'/':'');
   const self=properties(selection,href,entry);
   const child=req.headers.depth==='1'?await children(files,g.actor,scope,id,href,selection):'';
   res.status(207).type('application/xml').send('<?xml version="1.0" encoding="utf-8"?><d:multistatus xmlns:d="DAV:">'+self+child+'</d:multistatus>');
   return;
  }
  if(!entry||folder)throw new Fault(405,'METHOD_NOT_ALLOWED','Ordner werden nur lesend mit PROPFIND geöffnet.');
  if(req.method==='GET'||req.method==='HEAD'){
   if(!entry.head)throw new Fault(404,'NOT_FOUND','Noch keine Dateiversion.');
   const {record,stream}=await files.download(g.actor,scope,id,entry.head);
   return serveVersion(req,res,stream,record.spec.bytes,entry.value.name,'"'+entry.head+'"');
  }
 if(req.method!=='PUT')throw new Fault(405,'METHOD_NOT_ALLOWED','Diese WebDAV-Operation wird nicht unterstützt.');
 const match=req.headers['if-match'],none=req.headers['if-none-match'],key=req.headers['idempotency-key'];if(!key||!match&&!none)throw new Fault(428,'REVISION_REQUIRED','Ausgangs-ETag und stabile Versionskennung erforderlich.');const version=fileId(key);if(match&&none||none&&none!=='*'||match&&!/^"[a-f0-9-]{36}"$/.test(match))throw new Fault(422,'INVALID_INPUT','Bedingte Dateischreibung prüfen.');const base=none?null:fileId(match!.slice(1,-1));
 // A retried committed version is checked by the document service, including its original hash/base.
 if(entry.head!==version&&entry.head!==base)throw new Fault(412,'DOCUMENT_CONFLICT','Die Datei wurde inzwischen geändert.');
 const bytes=Number(req.headers['content-length']);if(!Number.isSafeInteger(bytes)||bytes<0)throw new Fault(422,'INVALID_UPLOAD','Bekannte Dateigröße erforderlich.');await files.receive(g.actor,scope,id,version,entry.value.name,bytes,base,req);res.set('ETag','"'+version+'"').status(204).end();
 });
 }catch(e){if(res.headersSent){res.destroy();return;}integrationFailure(res,e);}});}
