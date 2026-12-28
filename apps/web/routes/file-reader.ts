import type {LoaderFunctionArgs} from 'react-router';
import {appContext,filesContext,publicFailure} from '@betreuungsbuero/http-context';
import {fileScope,fileInvalid} from '@betreuungsbuero/contracts/files';
import {resources} from '@betreuungsbuero/resources/server';
import {fileHtml,fileLink,esc} from '../file-html.ts';
export async function loader({request,context}:LoaderFunctionArgs){const ctx=appContext(context);try{
 const q=new URL(request.url).searchParams;if([...q.keys()].some(k=>!['scope','parent','after'].includes(k)||q.getAll(k).length!==1))throw fileInvalid();
 const scope=fileScope(q.get('scope')??'office'),parent=q.get('parent')??'',s=filesContext(ctx),page=await s.read(ctx.actor,scope,q.get('after')??'','','',parent),catalog=(await resources.catalog()).resources;
 const path=(id:string)=>catalog.find(r=>r.id===id)!.url,paths={pdf:path('ocr:pdf.min.js'),pdfWorker:path('ocr:pdf.worker.min.js'),standardFonts:path('pdf-font:LiberationSans-Regular.ttf').replace(/[^/]+$/,'')};
 let body='<h2>Ordner gemeinsam lesen</h2><p><a href="/dateien?'+new URLSearchParams({scope,parent})+'">Zurück zum Ordner</a></p><p>Die aufgeführten Dateiversionen bleiben während des Lesens fest. Vorschauen und gespeicherte Markierungen werden beim Scrollen nachgeladen. Originale bleiben unverändert. Ohne Skripte stehen Versionsvorschau und Download bereit.</p><div id="folder-reader" data-scope="'+esc(scope)+'" data-paths="'+esc(JSON.stringify(paths))+'">';
 for(const e of page.entries){const name=esc(e.value.name);if(e.value.kind==='folder'){body+='<p>Unterordner: <a href="/dateien/lesen?'+new URLSearchParams({scope,parent:e.id})+'">'+name+'</a></p>';continue;}
  if(!e.head){body+='<article><h3>'+name+'</h3><p>Noch keine bestätigte Datei. <a href="'+fileLink(scope,e.id)+'">Dateiangaben öffnen</a></p></article>';continue;}
  const base='/api/v2/files/'+scope+'/'+e.id+'/versions/'+e.head;
  body+='<article data-reader-document data-id="'+e.id+'" data-version="'+e.head+'" data-base="'+base+'"><h3>'+name+'</h3><p><a href="'+base+'/content">Original herunterladen</a> · <a href="'+base+'/preview">Diese Version einzeln ansehen</a> · <a href="'+fileLink(scope,e.id)+'">Dateiangaben und Anmerkungen öffnen</a></p><details open><summary>Dokument anzeigen</summary><p role="status">Vorschau noch nicht geladen.</p><div data-reader-pages></div><button type="button" data-reader-retry hidden>Vorschau erneut versuchen</button></details></article>';
 }
 body+='</div>';if(!page.entries.length)body+='<p>Dieser Ordner enthält keine zugänglichen Dateien.</p>';if(page.next)body+='<p><a href="/dateien/lesen?'+new URLSearchParams({scope,parent,after:page.next})+'">Weitere Dateien dieses Ordners lesen</a></p>';
 return fileHtml(body,200,'reader');
 }catch(e){const f=publicFailure(e,ctx);return fileHtml('<p role="alert">'+esc(f.body.message)+'</p>',f.status);}}
