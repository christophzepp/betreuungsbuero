import type {OfficeFieldHistoryEntry} from '@betreuungsbuero/contracts/office-field-history';
import {officeWorkbookOutput} from './office-workbook.ts';
import type {OfficeWorkbook} from '@betreuungsbuero/contracts/office-workbook';
import type {FinanceReport,FinanceExportFormat} from '@betreuungsbuero/contracts/finance-report';
import {officeFields,officeLabels,officeStateLabel,officeChoiceLabel} from '@betreuungsbuero/contracts/office';
import {remunerationCalculation} from '@betreuungsbuero/domain/office-remuneration';
import {cents,decimal} from '@betreuungsbuero/domain/finance-money';
import {invoiceTotal} from '@betreuungsbuero/domain/office';
import type {OfficeLine,OfficeTraining} from '@betreuungsbuero/contracts/office';
import {Fault} from '@betreuungsbuero/contracts';
import {officeCommand,officeKind,officeDay,officeInvalid,type OfficeDirectory,type OfficeKind,type OfficeItem,type OfficePage,type OfficeCommand,type OfficeReceipt} from '@betreuungsbuero/contracts/office';
import {scheduleId,scheduleText,keys} from '@betreuungsbuero/contracts/scheduling';
import {qualificationPrefill,officeTotals,invoiceSuggestions} from '@betreuungsbuero/domain/office';
import {actorId} from './access.ts';
export type OfficeEvidence={id:string;filename:string;mime:string;sha256:string;bytes:number};
export type OfficeDetail={item:OfficeItem;revision:number;evidence:OfficeEvidence[];payments:{id:string;day:string;amount:string;transactionId?:string}[];history:{revision:number;actor:string;action:string;at:string}[];references?:{budget:{id:string;title:string}|null;transaction:{id:string;day:string;amount:string}|null}};
export type OfficeEvidenceCommand={id:string;evidenceId:string;mutationId:string;expectedRevision:number;filename:string;mime:string};
export interface OfficeRepository{
 assignmentChoices(actor:string):Promise<{code:string;name?:string}[]>;
 assignments(actor:string,id:string,before:number):Promise<OfficeDirectory>;
 people(actor:string):Promise<{actor:string;name:string}[]>;
 read(actor:string,kind:OfficeKind,after:string):Promise<OfficePage>;all(actor:string,kind:OfficeKind):Promise<OfficePage>;
 detail(actor:string,id:string):Promise<OfficeDetail>;change(actor:string,c:OfficeCommand):Promise<OfficeReceipt>;receipt(actor:string,id:string):Promise<OfficeReceipt>;
 history(actor:string,id:string,before?:number):Promise<OfficeDetail['history']>;
 removed?(actor:string,kind:OfficeKind):Promise<OfficePage>;
 fieldHistory?(actor:string,id:string,before?:number):Promise<OfficeFieldHistoryEntry[]>;
 evidenceAdd(actor:string,c:OfficeEvidenceCommand,bytes:Uint8Array):Promise<OfficeReceipt>;evidence(actor:string,id:string):Promise<{bytes:Uint8Array;filename:string;mime:string;sha256:string}>;
 output(actor:string,id:string):Promise<{bytes:Uint8Array;sha256:string}|null>;freeze(actor:string,id:string,hash:string,bytes:Uint8Array):Promise<void>;snapshotHash(actor:string,id:string):Promise<string>;
}
export type OfficeRenderer=(item:OfficeItem)=>Promise<Uint8Array>;
export function office(repo:OfficeRepository,renderer?:OfficeRenderer,table?:(r:FinanceReport,f:FinanceExportFormat)=>Promise<Uint8Array>,overview?:(r:FinanceReport)=>Promise<Uint8Array>,workbook?:(r:OfficeWorkbook)=>Promise<Uint8Array>,print?:(r:OfficeWorkbook)=>Promise<Uint8Array>){return {
 async printWorkbook(actor:string|null,kinds:unknown,includeFieldHistory=false,includeRemoved=false){if(!print)throw new Fault(503,'FINANCE_UNAVAILABLE','Bürodruckausgabe ist nicht eingerichtet.');return officeWorkbookOutput(repo,actorId(actor),kinds,print,includeFieldHistory,includeRemoved);},
 async originalWorkbook(actor:string|null,kinds:unknown,includeFieldHistory=false,includeRemoved=false){if(!workbook)throw new Fault(503,'FINANCE_UNAVAILABLE','Büroarbeitsmappe ist nicht eingerichtet.');return officeWorkbookOutput(repo,actorId(actor),kinds,workbook,includeFieldHistory,includeRemoved);},
 assignmentChoices:(actor:string|null)=>repo.assignmentChoices(actorId(actor)),
 assignments(actor:string|null,id='',before=0){
  if(!Number.isSafeInteger(before)||before<0||before>2147483647||before&&!id)throw officeInvalid('Fortsetzung des Zuordnungsverlaufs prüfen.');
  return repo.assignments(actorId(actor),id?scheduleId(id):'',before);
 },
 people:(actor:string|null)=>repo.people(actorId(actor)),
 async table(actor:string|null,value:unknown,format:FinanceExportFormat|'pdf'){const kind=officeKind(value),p=await repo.all(actorId(actor),kind),fields=officeFields[kind];if(p.next!==null)throw officeInvalid('Die Büroübersicht ist zu umfangreich für eine vollständige Ausgabe.');const rows=p.items.map(i=>[i.number||i.id,officeStateLabel(i),['invoice','trip'].includes(kind)?i.total:'',i.personName??'',...fields.map(f=>f.type==='choice'?officeChoiceLabel(String(i.value[f.key]??'')):String(i.value[f.key]??'')),i.value.lines?JSON.stringify(i.value.lines):'',i.value.trainings?JSON.stringify(i.value.trainings):'']);const title=officeLabels[kind]+' · Arbeitsübersicht',capturedAt=new Date().toISOString(),columns=['Kennung','Status','Belegbetrag EUR','Zugeordnete Person (bei Freigabe)',...fields.map(f=>f.label),'Positionen','Fortbildungen'],total='Bürostand '+p.revision+' · '+rows.length+' Einträge';const r:FinanceReport={id:crypto.randomUUID(),caseId:'office',title,revision:p.revision,day:capturedAt.slice(0,10),capturedAt,tables:[{title,columns,rows,total}],sections:[{title,rows:p.items.map((item,index)=>[...rows[index].slice(0,-2).map((v,n)=>v?columns[n]+': '+v:'').filter(Boolean),...(item.value.lines as OfficeLine[]??[]).map((line,n)=>`Position ${n+1}: ${line.description}\n${line.quantity} × ${item.state==='credit'?'-':''}${line.unitPrice} EUR`),...(item.value.trainings as OfficeTraining[]??[]).map((training,n)=>`Fortbildung ${n+1}: ${training.title}\n${training.day} · ${training.institution} · ${training.hours} Stunden${training.note?'\n'+training.note:''}`)]),total}]};if(format==='pdf'&&!overview||format!=='pdf'&&!table)throw new Fault(503,'FINANCE_UNAVAILABLE','Tabellenausgabe nicht eingerichtet.');const bytes=format==='pdf'?await overview!(r):await table!(r,format);if(JSON.stringify(await repo.all(actorId(actor),kind))!==JSON.stringify(p))throw new Fault(412,'REVISION_CONFLICT','Büroangaben oder Leserechte wurden vor Abschluss der Ausgabe geändert.');return bytes;
 },
 read:(actor:string|null,kind:unknown,after='')=>repo.read(actorId(actor),officeKind(kind),after?scheduleId(after):''),
 detail:(actor:string|null,id:string)=>repo.detail(actorId(actor),scheduleId(id)),
 async change(actor:string|null,input:unknown){const c=officeCommand(input),v=c.value;if(v?.kind==='invoice'&&v.calculation){const r=remunerationCalculation(v.calculation);if(v.stage!==r.input.stage||v.from!==r.parts.map(p=>p.from).sort()[0]||v.through!==r.parts.map(p=>p.through).sort().at(-1)||invoiceTotal(v.lines as OfficeLine[])!==r.total&&!String(v.amountReason).trim())throw officeInvalid('Abrechnungszeitraum und Einstufung müssen zur Berechnung passen; Betragsabweichung begründen.');}const who=actorId(actor);if(c.action==='issue'||c.action==='cancel'){try{await repo.receipt(who,c.mutationId);return repo.change(who,c);}catch(e){if(!(e instanceof Fault)||e.status!==404)throw e;}const d=await repo.detail(who,c.id);if(d.item.value.kind==='invoice'&&(c.action==='issue'&&d.item.state==='draft'||c.action==='cancel'&&d.item.state==='issued')){if(!renderer)throw new Fault(503,'FINANCE_UNAVAILABLE','Rechnungsausgabe nicht eingerichtet.');const value=c.action==='cancel'?{...d.item.value,title:'Storno: '+d.item.value.title,day:c.day}:d.item.value;await renderer({...d.item,snapshot:{schemaVersion:1,id:c.reversalId??c.id,number:'Vorschau',value,total:c.action==='cancel'?decimal(-cents(d.item.total)!):d.item.total,issuedAt:new Date().toISOString(),...(c.action==='cancel'?{originalId:c.id,originalNumber:d.item.number,reason:c.reason}:{})}});}}return repo.change(who,c);},
 async remuneration(actor:string|null,input:unknown){await repo.read(actorId(actor),'invoice','');return remunerationCalculation(input);},
 receipt:(actor:string|null,id:string)=>repo.receipt(actorId(actor),scheduleId(id)),
 async totals(actor:string|null){const page=await repo.all(actorId(actor),'budget');return {revision:page.revision,...officeTotals(page.items)};},
 async prefill(actor:string|null,owner:string,day:string){scheduleText(owner,200);officeDay(day);const page=await repo.all(actorId(actor),'qualification');return qualificationPrefill(page.items,owner,day);},
 async suggestions(actor:string|null){const who=actorId(actor),invoices=await repo.all(who,'invoice'),transactions=await repo.all(who,'transaction'),used=new Set<string>();const open:OfficeItem[]=[];for(const item of invoices.items){const d=await repo.detail(who,item.id);for(const p of d.payments)if(p.transactionId)used.add(p.transactionId);if(!d.payments.length&&!item.legacy)open.push(item);}return {revision:transactions.revision,proposals:invoiceSuggestions(open,transactions.items,used).map(p=>{const t=transactions.items.find(t=>t.id===p.transactionId)!;return {...p,amount:String(t.value.amount),day:String(t.value.day),bookingTitle:String(t.value.title),invoiceNumber:open.find(i=>i.id===p.invoiceId)!.number};})};},
 async export(actor:string|null,kind:unknown){const p=await repo.all(actorId(actor),officeKind(kind));return {schemaVersion:1,revision:p.revision,kind,items:p.items,totals:officeTotals(p.items)};},
 async evidenceAdd(actor:string|null,input:unknown,bytes:Uint8Array){keys(input,['id','evidenceId','mutationId','expectedRevision','filename','mime']);const c=input as OfficeEvidenceCommand;c.id=scheduleId(c.id);c.evidenceId=scheduleId(c.evidenceId);c.mutationId=scheduleId(c.mutationId);if(!Number.isSafeInteger(c.expectedRevision)||c.expectedRevision<1||!scheduleText(c.filename,200)||/[\\/\u0000-\u001f]/.test(c.filename)||!['application/pdf','image/png','image/jpeg'].includes(c.mime)||bytes.length<1||bytes.length>10485760)throw officeInvalid('Nachweis als PDF, PNG oder JPEG bis 10 MiB angeben.');return repo.evidenceAdd(actorId(actor),c,bytes);},
 evidence:(actor:string|null,id:string)=>repo.evidence(actorId(actor),scheduleId(id)),
 async pdf(actor:string|null,id:string){const who=actorId(actor),rid=scheduleId(id);const d=await repo.detail(who,rid);if(d.item.value.kind!=='invoice'||d.item.state==='draft')throw officeInvalid('Rechnung vor der Ausgabe verbindlich ausstellen.');let stored=await repo.output(who,rid);if(stored)return stored;
  if(d.item.legacy)throw new Fault(409,'DOCUMENT_NOT_READY','Historische Ausgabe fehlt. Originaldatei über den geprüften Import übernehmen; keine neue historische Ausgabe erzeugen.');
  if(!renderer)throw new Fault(503,'FINANCE_UNAVAILABLE','Rechnungsausgabe nicht eingerichtet.');const hash=await repo.snapshotHash(who,rid);const bytes=await renderer(d.item);await repo.freeze(who,rid,hash,bytes);stored=await repo.output(who,rid);if(!stored)throw new Fault(503,'RESULT_UNCONFIRMED','Ausgabe nicht bestätigt.');return stored;
 },
};}
export type Office=ReturnType<typeof office>;
