import {requireValue} from './model.ts';
import {draftSession} from './draft-transport.ts';
import {MutationTransferError,transmitMutation} from './mutation-client.ts';
import {caseDraftOperations,type CaseDraft} from './case-draft.ts';
import type {WorkPorts} from './draft-controller.ts';
const endpoint=(w:CaseDraft)=>`/api/v2/cases/${w.target.caseId}`;
async function read(url:string){const r=await fetch(url,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});if(r.status!==200)throw new MutationTransferError(r.status);requireValue(r.headers.get('content-type')?.includes('application/json'));return r.json();}
export const caseDraftPorts:WorkPorts<CaseDraft>={session:draftSession,
 async authorize(w){const v=await read(w.revision===0?'/api/v2/cases?limit=1':endpoint(w));requireValue(v.canManage===true&&(w.revision===0||v.canWrite===true),'Die Fallverwaltung ist nicht mehr freigegeben.');},
 async current(w){requireValue(w.revision>0,'Eine Fallanlage kann nur über ihre ursprüngliche Quittung bestätigt werden.');const v=await read(endpoint(w));requireValue(v.caseId===w.target.caseId&&v.canManage===true&&v.canWrite===true&&Number.isSafeInteger(v.revision)&&v.revision>0);return {revision:v.revision,values:{title:v.title,fileNumber:v.fileNumber,archived:!!v.archivedAt}};},
 send(w,csrf,signal){const p=w.pending!,fields={title:p.values.title,fileNumber:p.values.fileNumber};return transmitMutation({url:p.revision===0?'/api/v2/cases':endpoint(w),receiptUrl:`${endpoint(w)}/receipts/${p.id}`,method:p.revision===0?'POST':'PATCH',mutationId:p.id,expectedRevision:p.revision,csrf,signal,resolveFirst:true,body:p.revision===0?{caseId:w.target.caseId,fields}:{fields,archived:p.values.archived},accept:value=>{caseDraftOperations.accept(w,value);return value;}});}
};
