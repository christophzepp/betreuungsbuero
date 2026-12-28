import {Fault} from '@betreuungsbuero/contracts';
import {fileId,fileScope,fileInvalid} from '@betreuungsbuero/contracts/files';
import {fileWorkbookCollections,type FileWorkbook} from '@betreuungsbuero/contracts/file-workbook';
import type {FileRepository} from './file-ports.ts';
type Reader=Pick<FileRepository,'read'|'entry'|'details'|'source'>;
const conflict=()=>new Fault(412,'DOCUMENT_CONFLICT','Dateidaten oder Leserechte haben sich während der Ausgabe geändert. Bitte erneut ausgeben.');
const limit=()=>fileInvalid('Der Dokumentnachweis überschreitet 10.000 Verlaufseinträge oder 4 MiB Daten. Es wird keine unvollständige Datei ausgegeben.');
async function snapshot(repo:Reader,actor:string,scope:string,id:string):Promise<FileWorkbook>{
 const revision=(await repo.read(actor,scope,'','','')).revision,entry=await repo.entry(actor,scope,id),collections:FileWorkbook['collections']={history:[],versions:[],annotations:[],proposals:[]};
 let count=0,size=Buffer.byteLength(JSON.stringify(entry));
 for(const kind of fileWorkbookCollections){let after='';const seen=new Set<string>(),cursors=new Set<string>();
  for(;;){const page=await repo.details(actor,scope,id,after?{[kind]:after}:{},kind),rows=page[kind];if(!Array.isArray(rows)||Object.keys(page.next).some(k=>k!==kind))throw conflict();
   for(const row of rows){const key=String(kind==='history'?row.revision:row.id);if(!key||key==='undefined'||seen.has(key))throw conflict();seen.add(key);count++;size+=Buffer.byteLength(JSON.stringify(row));if(count>10000||size>4*1024*1024)throw limit();collections[kind].push(row);}
   const next=page.next[kind];if(!next)break;if(!rows.length||cursors.has(next)||next!==String(kind==='history'?rows.at(-1).revision:rows.at(-1).id))throw conflict();cursors.add(next);after=next;
  }
 }
 const source=await repo.source(actor,scope,id),model:FileWorkbook=JSON.parse(JSON.stringify({schemaVersion:1,revision,entry,collections,source}));if(Buffer.byteLength(JSON.stringify(model))>4*1024*1024)throw limit();
 if(JSON.stringify(await repo.entry(actor,scope,id))!==JSON.stringify(entry)||(await repo.read(actor,scope,'','','')).revision!==revision)throw conflict();return model;
}
export async function fileWorkbookOutput(repo:Reader,actor:string,scope:string,id:string,render:(model:FileWorkbook)=>Promise<Uint8Array>){scope=fileScope(scope);id=fileId(id);const model=await snapshot(repo,actor,scope,id),bytes=await render(model),current=await snapshot(repo,actor,scope,id);if(JSON.stringify(current)!==JSON.stringify(model))throw conflict();return bytes;}
