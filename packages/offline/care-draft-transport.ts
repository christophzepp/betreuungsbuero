import {careSection,type CarePage} from '@betreuungsbuero/contracts/care';
import {requireValue} from './model.ts';
import {draftSession} from './draft-transport.ts';
import {MutationTransferError,transmitMutation} from './mutation-client.ts';
import {careDraftOperations,careDraftValues,type CareDraft} from './care-draft.ts';
import type {WorkPorts} from './draft-controller.ts';
const endpoint=(w:CareDraft)=>`/api/v2/cases/${w.target.caseId}/care/${w.target.section}`;
async function read(w:CareDraft,entry:string){
  const response=await fetch(`${endpoint(w)}?entry=${encodeURIComponent(entry)}`,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
  if(response.status!==200)throw new MutationTransferError(response.status);
  requireValue(response.headers.get('content-type')?.includes('application/json'));const p=await response.json() as CarePage;
  requireValue(p.caseId===w.target.caseId&&p.section===w.target.section&&p.canWrite===true&&Number.isSafeInteger(p.revision)&&p.revision>0,'Dieser Bereich ist nicht zur Bearbeitung freigegeben.');return p;
}
export const careDraftPorts:WorkPorts<CareDraft>={session:draftSession,
  async authorize(w){await read(w,careSection(w.target.section).list?'':w.entry);},
  async current(w){const p=await read(w,w.entry);requireValue(p.record&&p.record.entry===w.entry.split('@')[0]);return {revision:p.revision,values:careDraftValues(p)};},
  send(w,csrf,signal){const p=w.pending!;return transmitMutation({url:endpoint(w),receiptUrl:`/api/v2/cases/${w.target.caseId}/care-receipts/${p.id}`,
    method:'POST',mutationId:p.id,expectedRevision:p.revision,csrf,signal,resolveFirst:true,body:{entry:p.entry,action:p.action,changes:p.changes},accept:value=>{careDraftOperations.accept(w,value);return value;}});},
};
