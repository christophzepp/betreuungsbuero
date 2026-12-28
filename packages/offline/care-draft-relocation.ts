import {careLink,careSection,type CarePage} from '@betreuungsbuero/contracts/care';
import {requireValue} from './model.ts';
import {same} from './draft-state.ts';
import {MutationTransferError} from './mutation-client.ts';
import {careDraftValues,parseCareDraft,type CareDraft,type CareFields} from './care-draft.ts';
import type {DraftController} from './draft-controller.ts';
export type CareCandidate={entry:string;revision:number;values:CareFields};
export const positionalCareDraft=(w:CareDraft)=>/^\d+@\d+$/.test(w.entry)&&careSection(w.target.section).list;
type Read=(work:CareDraft,entry:string,cursor?:string)=>Promise<CarePage>;
export const readCareCandidate:Read=async(w,entry,cursor='0')=>{
 const response=await fetch(`/api/v2/cases/${w.target.caseId}/care/${w.target.section}?entry=${encodeURIComponent(entry)}&cursor=${encodeURIComponent(cursor)}`,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
 if(response.status!==200)throw new MutationTransferError(response.status);
 requireValue(response.headers.get('content-type')?.includes('application/json'));
 const page=await response.json() as CarePage;
 requireValue(page.caseId===w.target.caseId&&page.section===w.target.section&&page.canWrite===true&&Number.isSafeInteger(page.revision)&&page.revision>0,'Dieser Bereich ist nicht zur Bearbeitung freigegeben.');return page;
};
function eligible(c:DraftController<CareDraft>){
 requireValue(!c.busy&&!c.disposed&&c.outcome==='conflict'&&c.work.pending&&positionalCareDraft(c.work),'Nur einen endgültig abgewiesenen alten Listenauftrag nach Vergleich neu zuordnen.');
}
export async function relocationList(c:DraftController<CareDraft>,cursor='0',read=readCareCandidate){
 eligible(c);await c.verifiedSession();eligible(c);return read(c.work,'',cursor);
}
export async function relocationCandidate(c:DraftController<CareDraft>,entry:string,read=readCareCandidate):Promise<CareCandidate>{
 eligible(c);await c.verifiedSession();eligible(c);const p=await read(c.work,entry);
 requireValue(p.record&&p.record.entry===entry.split('@')[0]);
 return {entry:careLink(p.record.entry,p.revision,p.section,p.record.identity),revision:p.revision,values:careDraftValues(p)};
}
export function relocateCareDraft(w:CareDraft,current:CareCandidate):CareDraft{
 requireValue(positionalCareDraft(w)&&w.pending&&w.history.length<8,'Der Entwurf kann nicht neu zugeordnet werden. Bitte eine Rettungsdatei sichern.');
 requireValue(current.entry!==''&&current.entry!=='new'&&current.revision>w.revision);
 const values={...current.values,...Object.fromEntries(Object.entries(w.values).filter(([key,value])=>value!==w.base[key]))};
 // The encrypted slot stays tied to the original form. The rejected positional command is retained.
 return parseCareDraft({...w,entry:current.entry,revision:current.revision,base:current.values,values,pending:null,receipt:null,history:[...w.history,w.pending]});
}
export async function confirmCareRelocation(c:DraftController<CareDraft>,selected:CareCandidate,read=readCareCandidate){
 eligible(c);c.busy=true;c.notify();
 try{
  await c.verifiedSession();if(c.disposed)return;
  const page=await read(c.work,selected.entry);
  requireValue(page.record&&page.record.entry===selected.entry.split('@')[0]&&page.revision===selected.revision&&same(careDraftValues(page),selected.values),'Der ausgewählte Eintrag wurde inzwischen geändert. Bitte erneut auswählen und vergleichen.');
  if(c.disposed)return;
  c.work=relocateCareDraft(c.work,selected);c.conflict=undefined;c.error='';c.outcome='idle';await c.persist();
 }finally{c.busy=false;c.notify();}
}
