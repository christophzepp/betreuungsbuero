import {Fault} from '@betreuungsbuero/contracts';
import {fileCommand,fileId} from '@betreuungsbuero/contracts/files';
import type {Files} from './files.ts';
import type {Communication} from './communication.ts';
export async function fileToChat(files:Files,communication:Communication,actor:string|null,c:{scope:string;id:string;versionId:string;threadId:string;attachmentId:string;communicationMutationId:string;communicationRevision:number;expectedRevision:number;mutationId:string}){
 const {communicationRevision,...values}=c;
 const link=fileCommand({...values,action:'chatLink'});
 const source=await files.entry(actor,link.scope,link.id);
 if(!source.canWrite)throw new Fault(403,'WRITE_FORBIDDEN','Für die Übergabe fehlt das Schreibrecht auf die Datei.');
 const thread=await communication.entry(actor,fileId(link.threadId));
 if(thread.value.kind!=='thread'||thread.deleted||source.deleted||source.scope!=='office'&&thread.value.caseId!==source.scope)
  throw new Fault(422,'INVALID_INPUT','Falldateien nur in einen Chat desselben Falls übernehmen.');
 const bytes=await files.download(actor,link.scope,link.id,fileId(link.versionId));
 try{
  const {filename,bytes:size,sha256}=bytes.record.spec;
  if(size>26214400)throw new Fault(413,'BODY_TOO_LARGE','Chat-Anlagen sind auf 25 MiB begrenzt.');
  const attach=await communication.stageAttachment(actor,{
   id:thread.id,action:'attach',mutationId:link.communicationMutationId,expectedRevision:communicationRevision,
   attachment:{id:link.attachmentId,parentId:thread.id,name:filename,bytes:size,sha256}
  },bytes.stream);
  return files.commitChat(actor,link,attach);
 }finally{bytes.stream.destroy();}
}
