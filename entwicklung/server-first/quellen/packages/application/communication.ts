import {contactWorkbookOutput} from './contact-workbook.ts';import type {ContactWorkbook} from '@betreuungsbuero/contracts/contact-workbook';
import {importContacts,contactPreference} from './communication-addressbook.ts';
import type {communicationDocuments} from './communication-documents.ts';
import {dispatchWarnings} from './communication-warnings.ts';
import type {communicationChat} from './communication-chat.ts';
import type {communicationCarddav} from './communication-carddav.ts';
import type {communicationMail} from './communication-mail.ts';
import {Fault} from '@betreuungsbuero/contracts';
import {actorId} from './access.ts';
import {communicationCommand,commId,communicationKinds,attachmentValue,validateDispatch,type CommunicationEntry,type CommunicationCommand,type CommunicationReceipt,type CommunicationAttachment} from '@betreuungsbuero/contracts/communication';
import type {UploadSpec} from '@betreuungsbuero/contracts/documents';
import type {DocumentStore} from './document-ports.ts';
import type {CommunicationRepository,CommunicationProvider,CommunicationResult} from './communication-ports.ts';
export type {CommunicationRepository,CommunicationProvider,CommunicationResult,CommunicationSnapshot} from './communication-ports.ts';
const spec=(a:CommunicationAttachment):UploadSpec=>({schemaVersion:1,filename:a.name,bytes:a.bytes,sha256:a.sha256,baseVersionId:null});
export function communication(repo:CommunicationRepository,store:DocumentStore,provider?:CommunicationProvider,mail?:ReturnType<typeof communicationMail>,card?:ReturnType<typeof communicationCarddav>,chat?:ReturnType<typeof communicationChat>,copyDocument?:ReturnType<typeof communicationDocuments>,workbook?:(m:ContactWorkbook)=>Promise<Uint8Array>){const service={
 contactWorkbook:(actor:string|null)=>{const who=actorId(actor);if(!workbook)throw new Fault(503,'COMMUNICATION_UNAVAILABLE','Adressbuchausgabe ist nicht eingerichtet.');return contactWorkbookOutput(repo,who,workbook);},
 contactActivity:(actor:string|null,id:string,after='')=>repo.contactActivity(actorId(actor),commId(id),after),
 runContacts:(limit=25)=>card?.run(limit)??Promise.resolve({contacts:0,blocked:0}),
 mailReturns:(actor:string|null,id:string)=>mail?.returns(actor,id)??Promise.resolve([]),
 documentCopies:(actor:string|null,id:string)=>repo.documentCopies(actorId(actor),commId(id)),
 dispatchWarnings:(actor:string|null,id:string)=>dispatchWarnings(repo,actorId(actor),id),
 chatState:(actor:string|null,id:string)=>{if(!chat)throw new Fault(503,'COMMUNICATION_UNAVAILABLE','Chatstatus fehlt.');return chat.state(actor,id);},
 cardList:(actor:string|null,id:string)=>{if(!card)throw new Fault(503,'COMMUNICATION_UNAVAILABLE','CardDAV fehlt.');return card.list(actor,id);},
 cardPreview:(actor:string|null,id:string,href:string)=>{if(!card)throw new Fault(503,'COMMUNICATION_UNAVAILABLE','CardDAV fehlt.');return card.preview(actor,id,href);},
 cardBindings:(actor:string|null,id:string)=>card?.bindings(actor,id)??Promise.resolve([]),
 cardBinding:(actor:string|null,id:string,sourceId?:string)=>card?.binding(actor,id,sourceId)??Promise.resolve(null),
 runMail:()=>mail?.run()??Promise.resolve({mailboxes:0,rules:0,blocked:0}),
 folders:(actor:string|null,id:string)=>{if(!mail)throw new Fault(503,'COMMUNICATION_UNAVAILABLE','Postfachzugang fehlt.');return mail.folders(actor,id);},
 messages:(actor:string|null,thread:string,after='')=>repo.messages(actorId(actor),commId(thread),after?commId(after):''),
 async runScheduled(limit=25){if(!Number.isInteger(limit)||limit<1||limit>100)throw new Error('COMMUNICATION_WORKER_LIMIT');let processed=0,blocked=0;for(const job of await repo.due(limit)){try{const revision=(await repo.read(job.actor,'','')).revision;await service.change(job.actor,{id:job.id,mutationId:crypto.randomUUID(),expectedRevision:revision,action:'dispatch',...(job.confirmedWarnings?{confirmedWarnings:job.confirmedWarnings}:{})});processed++;}catch{blocked++;}}return {processed,blocked};},
 async read(actor:string|null,kind='',after='',viewId='',mailStatus='inbox'){if(kind&&!communicationKinds.includes(kind as any))throw new Fault(422,'INVALID_INPUT','Ansicht prüfen.');const who=actorId(actor);let filter;if(kind==='mail'){if(!['inbox','snoozed','all'].includes(mailStatus))throw new Fault(422,'INVALID_INPUT','Postfachansicht prüfen.');filter={type:'mail',status:mailStatus};}if(viewId){const view=await repo.entry(who,commId(viewId));if(kind!=='contact'||view.deleted||view.value.kind!=='view')throw new Fault(422,'INVALID_INPUT','Adressbuchansicht prüfen.');filter=view.value.data;}return repo.read(who,kind,after?commId(after):'',filter);},
 entry:(actor:string|null,id:string)=>repo.entry(actorId(actor),commId(id)),
 receipt:(actor:string|null,id:string)=>repo.receipt(actorId(actor),commId(id)),
 history:(actor:string|null,id:string)=>repo.history(actorId(actor),commId(id)),
 attachments:(actor:string|null,id:string)=>repo.attachments(actorId(actor),commId(id)),
 async download(actor:string|null,parentId:string,id:string){const who=actorId(actor),a=(await repo.attachments(who,commId(parentId))).find(a=>a.id===commId(id));if(!a)throw new Fault(404,'NOT_FOUND','Anhang nicht verfügbar.');return {attachment:a,stream:await store.open(a.id,spec(a))};},
 async stageAttachment(actor:string|null,input:unknown,chunks:AsyncIterable<Uint8Array>){
  const who=actorId(actor),c=communicationCommand(input);
  if(c.action!=='attach')throw new Fault(422,'INVALID_INPUT','Uploadauftrag prüfen.');
  const parent=await repo.entry(who,c.id,true);
  if(parent.deleted||parent.state!=='draft'||!['draft','thread'].includes(parent.value.kind))throw new Fault(409,'COMMUNICATION_CONFLICT','Anhänge können nur an offene Entwürfe und Chats angefügt werden.');
  const a=attachmentValue(c.attachment);
  await store.stage(a.id,spec(a),chunks);
  await store.inspect(a.id,spec(a));
  return c;
 },
 async upload(actor:string|null,input:unknown,chunks:AsyncIterable<Uint8Array>){
  const c=await service.stageAttachment(actor,input,chunks);
  return repo.change(actorId(actor),c);
 },
 async change(actor:string|null,input:unknown){if(input&&typeof input==='object'&&(input as {action?:string}).action==='contactPreference')return contactPreference(repo,actor,input);if(input&&typeof input==='object'&&(input as {action?:string}).action==='importContacts')return importContacts(repo,actor,input);if(input&&typeof input==='object'&&(input as {action?:string}).action==='copyDocument'){if(!copyDocument)throw new Fault(503,'COMMUNICATION_UNAVAILABLE','Dokumentenübernahme fehlt.');return copyDocument(actor,input);}if(input&&typeof input==='object'&&String((input as {action?:string}).action).startsWith('chat')){if(!chat)throw new Fault(503,'COMMUNICATION_UNAVAILABLE','Chatstatus fehlt.');return chat.change(actor,input);}if(input&&typeof input==='object'&&String((input as {action?:string}).action).startsWith('card')){if(!card)throw new Fault(503,'COMMUNICATION_UNAVAILABLE','CardDAV fehlt.');return card.change(actor,input);}if(input&&typeof input==='object'&&String((input as {action?:string}).action).startsWith('mail')){if(!mail)throw new Fault(503,'COMMUNICATION_UNAVAILABLE','Postfachzugang fehlt.');return mail.change(actor,input);}const who=actorId(actor),c=communicationCommand(input);if(c.action==='attach')throw new Fault(422,'INVALID_INPUT','Anhänge über den geprüften Upload übertragen.');
  if(c.value?.kind==='message'&&c.value.data.provenance)throw new Fault(422,'INVALID_INPUT','Historische KI-Herkunft wird nur durch die geprüfte Migration gesetzt.');
  if(['dispatch','schedule'].includes(c.action)){try{await repo.receipt(who,c.mutationId);const {claimToken:_,...receipt}=await repo.change(who,c);return receipt;}catch(e){if(!(e instanceof Fault)||e.status!==404)throw e;}const warnings=await dispatchWarnings(repo,who,c.id);if(warnings.some(w=>!c.confirmedWarnings?.includes(w)))throw new Fault(422,'INVALID_INPUT','Versandhinweise vor Freigabe prüfen und ausdrücklich bestätigen.');}
  if(c.action==='schedule'){const entry=await repo.entry(who,c.id,true),account=await repo.entry(who,commId(entry.value.data.accountId));validateDispatch(entry,account,Infinity);if(!provider)throw new Fault(503,'COMMUNICATION_UNAVAILABLE','Versandtransport fehlt.');provider.prepare(account);}
  if(!['dispatch','reconcile'].includes(c.action))return repo.change(who,c);
  const publicReceipt=(r:CommunicationReceipt&{claimToken?:string})=>{const {claimToken:_,...rest}=r;return rest;};
  try{await repo.receipt(who,c.mutationId);return publicReceipt(await repo.change(who,c));}catch(e){if(!(e instanceof Fault)||e.status!==404)throw e;}
  if(!provider)throw new Fault(503,'COMMUNICATION_UNAVAILABLE','Für dieses Büro ist kein Versandtransport eingerichtet. Der Entwurf bleibt gespeichert.');
  const entry=await repo.entry(who,c.id,true),account=await repo.entry(who,commId(entry.value.data.accountId));if(c.action==='dispatch')validateDispatch(entry,account);provider.prepare(account);
  const attachments=await repo.attachments(who,c.id);for(const a of attachments)await store.inspect(a.id,spec(a));
  const token=crypto.randomUUID(),receipt=await repo.change(who,c,token);
  if(receipt.claimToken===token&&await repo.claim(who,c.id,token)){
   let result:CommunicationResult|null=null;
   try{result=c.action==='reconcile'?await provider.reconcile(account,entry):await provider.send(account,entry,attachments,async id=>{await repo.entry(who,c.id);const a=attachments.find(x=>x.id===id);if(!a)throw new Error('ATTACHMENT_SCOPE');return store.open(id,spec(a));});}catch{/* Preserve existing provider acceptance when a read-only lookup fails. */}
   if(!result&&c.action==='reconcile'&&entry.state==='accepted')result={state:'accepted',providerId:entry.providerId,evidence:entry.providerEvidence};
   if(result&&['accepted','delivered','rejected'].includes(result.state)&&typeof result.providerId==='string'&&result.providerId.length>0&&result.providerId.length<=2000&&typeof result.evidence==='string'&&result.evidence.length>0&&result.evidence.length<=4000)await repo.finish(c.id,token,result);
  }return publicReceipt(receipt);
 },
};return service;}
export type Communication=ReturnType<typeof communication>;
