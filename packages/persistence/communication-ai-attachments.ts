import {Fault} from '@betreuungsbuero/contracts';
import type {CommunicationRepository} from '@betreuungsbuero/application/communication-ports';
import type {ChatAttachment} from '@betreuungsbuero/application/communication-chat';
import type {DocumentStore} from '@betreuungsbuero/application/document-ports';
// The provider JSON formats require base64. Bound the complete selection before opening any bytes.
export function communicationAiAttachments(repo:CommunicationRepository,store:DocumentStore){return async(actor:string,thread:string,ids:string[]):Promise<ChatAttachment[]>=>{
 const available=await repo.attachments(actor,thread),selected=ids.map(id=>available.find(a=>a.id===id));
 if(selected.some(a=>!a)||selected.reduce((n,a)=>n+a!.bytes,0)>8*1024*1024)throw new Fault(422,'INVALID_INPUT','Bis zu fünf Anhänge dieses Chats mit zusammen höchstens 8 MiB auswählen.');
 const result:ChatAttachment[]=[];
 for(const a of selected){await repo.entry(actor,thread,true);const file=a!,spec={schemaVersion:1 as const,filename:file.name,bytes:file.bytes,sha256:file.sha256,baseVersionId:null};await store.inspect(file.id,spec);const stream=await store.open(file.id,spec),chunks:Buffer[]=[];let count=0;
  try{for await(const chunk of stream){count+=chunk.length;if(count>file.bytes)throw Error('AI_ATTACHMENT_SIZE');chunks.push(Buffer.from(chunk));}}finally{stream.destroy();}
  const data=Buffer.concat(chunks);if(count!==file.bytes)throw Error('AI_ATTACHMENT_SIZE');const mediaType=data.subarray(0,5).toString()==='%PDF-'?'application/pdf':data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'image/png':data[0]===255&&data[1]===216&&data[2]===255?'image/jpeg':null;
  if(!mediaType)throw new Fault(422,'INVALID_INPUT','Für KI-Anlagen PDF, PNG oder JPEG verwenden.');result.push({id:file.id,name:file.name,sha256:file.sha256,mediaType,base64:data.toString('base64')});
 }
 return result;
};}
