import {Fault} from '@betreuungsbuero/contracts';import {communicationInvalid} from '@betreuungsbuero/contracts/communication';import type {ContactWorkbook} from '@betreuungsbuero/contracts/contact-workbook';import type {CommunicationRepository} from './communication-ports.ts';
type Reader=Pick<CommunicationRepository,'read'|'entry'|'history'>;
const conflict=()=>new Fault(412,'REVISION_CONFLICT','Kontakte oder Leserechte haben sich während der Ausgabe geändert. Bitte erneut ausgeben.');
async function snapshot(repo:Reader,actor:string):Promise<ContactWorkbook>{let after='',revision:number|undefined;const records:ContactWorkbook['records']=[],seen=new Set<string>(),cursors=new Set<string>();
 for(let pageNumber=0;pageNumber<50;pageNumber++){
  const page=await repo.read(actor,'contact',after);revision??=page.revision;if(page.revision!==revision)throw conflict();
  for(const entry of page.entries){if(seen.has(entry.id)||entry.value.kind!=='contact')throw conflict();seen.add(entry.id);if(entry.deleted||entry.value.caseId||entry.value.visibility!=='office')continue;
   if(records.length>=1000)throw communicationInvalid('Höchstens 1.000 büroeigene Kontakte je Arbeitsmappe.');const current=await repo.entry(actor,entry.id);if(JSON.stringify(current)!==JSON.stringify(entry))throw conflict();const history=await repo.history(actor,entry.id);if(history.length>=100)throw communicationInvalid('Ein Kontaktverlauf erreicht die Abfragegrenze. Eine möglicherweise unvollständige Arbeitsmappe wird nicht ausgegeben.');records.push({entry,history});
  }
  if(!page.next)return {revision,records};if(cursors.has(page.next)||!page.entries.some(e=>e.id===page.next))throw conflict();cursors.add(page.next);after=page.next;
 }
 throw communicationInvalid('Die Kontaktliste überschreitet 5.000 geprüfte Einträge. Die Arbeitsmappe wird nicht unvollständig ausgegeben.');
}
export async function contactWorkbookOutput(repo:Reader,actor:string,render:(m:ContactWorkbook)=>Promise<Uint8Array>){const model=await snapshot(repo,actor),bytes=await render(model),current=await snapshot(repo,actor);if(JSON.stringify(current)!==JSON.stringify(model))throw conflict();return bytes;}
