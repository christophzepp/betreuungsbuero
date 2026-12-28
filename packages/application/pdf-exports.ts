import {Fault} from '@betreuungsbuero/contracts';
import {actorId,resourceId} from './access.ts';
import {pdfRequest,type PdfExportRequest,type PdfTemplate,type PdfRecipe,type PdfExportRecord,type PdfManifest,type PdfSnapshot} from '@betreuungsbuero/contracts/pdf-export';
export interface PdfExportRepository{
 access(actor:string,caseId:string):Promise<{revision:number;title:string;canWrite:boolean}>;
 reserve(actor:string,request:PdfExportRequest,template:PdfTemplate,recipe:PdfRecipe):Promise<PdfExportRecord>;
 read(actor:string,caseId:string,id:string):Promise<PdfExportRecord>;
 list(actor:string,caseId:string,before?:string):Promise<{id:string;templateId:string;capturedAt:string;status:string}[]>;
 quarantine(actor:string,caseId:string,id:string):Promise<void>;
}
export interface PdfExportStore{
 catalog():Promise<PdfTemplate[]>;prepare(template:PdfTemplate):Promise<PdfRecipe>;
 docx(snapshot:PdfSnapshot,manifest:PdfManifest):Uint8Array;
 open(id:string,manifest:PdfManifest):Promise<Buffer>;
}
export function pdfExports(repository:PdfExportRepository,store:PdfExportStore){return {
 async catalog(actor:string|null,caseId:string){const access=await repository.access(actorId(actor),resourceId(caseId));return {...access,templates:await store.catalog()};},
 async create(actor:string|null,value:unknown){const who=actorId(actor),request=pdfRequest(value);await repository.access(who,resourceId(request.caseId));const template=(await store.catalog()).find(t=>t.id===request.templateId);if(!template)throw new Fault(422,'PDF_TEMPLATE_UNAVAILABLE','Der Vordruck ist nicht verfügbar.');return repository.reserve(who,request,template,await store.prepare(template));},
 async read(actor:string|null,caseId:string,id:string){const who=actorId(actor),record=await repository.read(who,resourceId(caseId),resourceId(id));if(record.status==='ready'&&record.manifest){try{await store.open(record.snapshot.exportId,record.manifest);}catch{await repository.quarantine(who,caseId,id);return repository.read(who,caseId,id);}}return record;},
 async docx(actor:string|null,caseId:string,id:string){
   const who=actorId(actor),r=await repository.read(who,resourceId(caseId),resourceId(id));
   if(r.status!=='ready'||!r.manifest)throw new Fault(409,'PDF_NOT_READY','Die PDF-Ausgabe ist noch nicht bestätigt.');
   if(!r.snapshot.payload.textDocument)throw new Fault(422,'PDF_INPUT_INVALID','Nur Textdokumente unterstützen diese Arbeitskopie.');
   try{await store.open(r.snapshot.exportId,r.manifest);}
   catch{await repository.quarantine(who,caseId,id);throw new Fault(503,'PDF_INTEGRITY','Die gespeicherte Ausgabe stimmt nicht mit dem Nachweis überein.');}
   return store.docx(r.snapshot,r.manifest);
 },
 async download(actor:string|null,caseId:string,id:string){const who=actorId(actor),record=await repository.read(who,resourceId(caseId),resourceId(id));if(record.status!=='ready'||!record.manifest)throw new Fault(409,'PDF_NOT_READY','Die PDF-Ausgabe ist noch nicht bestätigt.');try{return await store.open(record.snapshot.exportId,record.manifest);}catch{await repository.quarantine(who,caseId,id);throw new Fault(503,'PDF_INTEGRITY','Die gespeicherte PDF-Datei stimmt nicht mit dem Nachweis überein.');}},
 list:(actor:string|null,caseId:string,before?:string)=>repository.list(actorId(actor),resourceId(caseId),before&&resourceId(before)),
 };}
export type PdfExports=ReturnType<typeof pdfExports>;
