import type {Express,Request} from 'express';
import type {Integrations} from '@betreuungsbuero/application/integrations';
import {Fault} from '@betreuungsbuero/contracts';
import {integrationCase} from '@betreuungsbuero/contracts/integrations';
import {filesContext,type AppContext} from '@betreuungsbuero/http-context';
import {fileId,fileScope,type FileEntry} from '@betreuungsbuero/contracts/files';
import {integrationPermission} from './integration-command.ts';
import {integrationBearer,integrationFailure,integrationOrigin,escapeIntegration as esc} from './integration-transport.ts';
const methods='GET,HEAD,PROPFIND,PUT,OPTIONS';
const folderMethods='PROPFIND,OPTIONS';
function properties(href:string,name:string,version:string|null,folder:boolean){
 const type=folder?'<d:collection/>':'';
 const etag=folder?'':'<d:getetag>'+esc('"'+(version||'empty')+'"')+'</d:getetag>';
 const display=esc(name.replace(/[\uFFFE\uFFFF]/g,'�'));
 return '<d:response><d:href>'+href+'</d:href><d:propstat><d:prop><d:displayname>'+display+
  '</d:displayname>'+etag+'<d:resourcetype>'+type+'</d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>';
}
async function checkProbe(req:Request,folder:boolean){
 if(req.headers.depth!=='0'&&!(folder&&req.headers.depth==='1'))
  throw new Fault(422,'INVALID_INPUT','Depth 0 oder für Ordner auch 1 erforderlich.');
 const oversized=()=>new Fault(413,'BODY_TOO_LARGE','Anfrage zu groß.');
 if(Number(req.headers['content-length']??0)>4096)throw oversized();
 // Fixed property set, never parse or resolve client XML.
 let bytes=0;
 for await(const chunk of req){bytes+=chunk.length;if(bytes>4096)throw oversized();}
}
async function children(files:ReturnType<typeof filesContext>,actor:string,scope:string,parent:string,href:string){
 let after='',revision:number|undefined;
 const rows:string[]=[];
 for(let page=0;page<10;page++){
  const result=await files.read(actor,scope,after,'','',parent);
  if(revision!==undefined&&revision!==result.revision)
   throw new Fault(412,'DOCUMENT_CONFLICT','Ordner wurde inzwischen geändert. Bitte neu laden.');
  revision=result.revision;
  for(const item of result.entries){
   const folder=item.value.kind==='folder';
   if(item.deleted||item.scope!==scope||item.value.parentId!==parent||!folder&&!item.head)continue;
   rows.push(properties(href+fileId(item.id)+(folder?'/':''),item.value.name,item.head,folder));
  }
  if(!result.next)return rows.join('');
  after=result.next;
 }
 throw new Fault(422,'INVALID_INPUT','Zu großer Ordner. Bitte Unterordner in der Fallakte verwenden.');
}
export function integrationDav(app:Express,service:Integrations){
 app.all(['/dav/v2/:scope','/dav/v2/:scope/:id','/dav/v2/:scope/:id/*'],async(req,res)=>{try{
 res.set('Cache-Control','private, no-store');
 await service.withGrant(integrationBearer(req),async g=>{
  integrationOrigin(req,res,g);
  if(g.channel!=='webdav')throw new Fault(403,'WRITE_FORBIDDEN','WebDAV-Zugang erforderlich.');
  const ctx=res.locals.poc as AppContext,scope=fileScope(req.params.scope),write=req.method==='PUT';
  integrationCase(g,scope);
  await integrationPermission(ctx,g,write?'documents:write':'documents:read','/api/v2/files',write);
  const files=filesContext(ctx),trail=req.path.replace(/\/$/,'').split('/').slice(4).map(fileId);
  if(trail.length>32)throw new Fault(422,'INVALID_INPUT','Ordnerpfad zu lang.');
  let entry:FileEntry|undefined;
  const missing=()=>new Fault(404,'NOT_FOUND','Datei nicht verfügbar.');
  for(let i=0;i<trail.length;i++){
   entry=await files.entry(g.actor,scope,trail[i],write&&i===trail.length-1);
   if(entry.deleted||i<trail.length-1&&entry.value.kind!=='folder'||i>0&&entry.value.parentId!==trail[i-1])throw missing();
  }
  const folder=!entry||entry.value.kind==='folder',id=entry?.id||'';
  if(!folder&&req.path.endsWith('/'))throw missing();
  res.set('Allow',folder?folderMethods:methods);
  if(!folder)res.set('ETag','"'+(entry?.head||'empty')+'"');
  if(req.method==='PROPFIND'){
   await checkProbe(req,folder);
   if(!entry)await files.read(g.actor,scope,'','','','');
   const href='/dav/v2/'+[scope,...trail].join('/')+(folder?'/':'');
   const self=properties(href,entry?.value.name||'Dokumente',entry?.head||null,folder);
   const child=req.headers.depth==='1'?await children(files,g.actor,scope,id,href):'';
   res.status(207).type('application/xml').send('<?xml version="1.0" encoding="utf-8"?><d:multistatus xmlns:d="DAV:">'+self+child+'</d:multistatus>');
   return;
  }
  if(!entry||folder)throw new Fault(405,'METHOD_NOT_ALLOWED','Ordner werden nur lesend mit PROPFIND geöffnet.');
 if(req.method==='GET'||req.method==='HEAD'){if(!entry.head)throw new Fault(404,'NOT_FOUND','Noch keine Dateiversion.');const {record,stream}=await files.download(g.actor,scope,id,entry.head);res.set({'Content-Type':'application/octet-stream','Content-Length':String(record.spec.bytes),'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(entry.value.name)});if(req.method==='HEAD'){stream.destroy();res.end();}else{await new Promise<void>((resolve,reject)=>{stream.on('error',reject);res.once('close',()=>{stream.destroy();resolve();});res.once('finish',resolve);stream.pipe(res);});}return;}
 if(req.method!=='PUT')throw new Fault(405,'METHOD_NOT_ALLOWED','Diese WebDAV-Operation wird nicht unterstützt.');
 const match=req.headers['if-match'],none=req.headers['if-none-match'],key=req.headers['idempotency-key'];if(!key||!match&&!none)throw new Fault(428,'REVISION_REQUIRED','Ausgangs-ETag und stabile Versionskennung erforderlich.');const version=fileId(key);if(match&&none||none&&none!=='*'||match&&!/^"[a-f0-9-]{36}"$/.test(match))throw new Fault(422,'INVALID_INPUT','Bedingte Dateischreibung prüfen.');const base=none?null:fileId(match!.slice(1,-1));
 // A retried committed version is checked by the document service, including its original hash/base.
 if(entry.head!==version&&entry.head!==base)throw new Fault(412,'DOCUMENT_CONFLICT','Die Datei wurde inzwischen geändert.');
 const bytes=Number(req.headers['content-length']);if(!Number.isSafeInteger(bytes)||bytes<0)throw new Fault(422,'INVALID_UPLOAD','Bekannte Dateigröße erforderlich.');await files.receive(g.actor,scope,id,version,entry.value.name,bytes,base,req);res.set('ETag','"'+version+'"').status(204).end();
 });
 }catch(e){if(res.headersSent){res.destroy();return;}integrationFailure(res,e);}});}
