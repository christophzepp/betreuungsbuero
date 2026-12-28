import type {Pool} from 'pg';
import {Fault} from '@betreuungsbuero/contracts';
import type {CaseAssignments,AssignCase} from '@betreuungsbuero/contracts/cases';
import {commitMutation} from './mutation.ts';
import {databaseFault} from './occ.ts';
export function caseAssignments(pool:Pool){return {
 async assignments(actor:string,caseId:string,q:string){try{const {rows}=await pool.query('SELECT public.poc_case_assignment_read($1,$2) value,public.poc_case_assignment_people($1,$2,$3) people,c.revision FROM public.poc_cases c WHERE id=$2',[actor,caseId,q]);if(!rows[0])throw new Fault(404,'NOT_FOUND','Fall nicht freigegeben.');return rows[0] as {value:CaseAssignments;revision:number;people:{id:string;name:string;active:boolean}[]};}catch(e){throw databaseFault(e);}},
 assign(actor:string,c:AssignCase){return commitMutation(pool,{actor,caseId:c.caseId,mutationId:c.mutationId,operation:'case.assignment.v1',payload:[c.expectedRevision,c.value]},async db=>{
  const {rows}=await db.query('SELECT public.poc_case_assignment_change($1,$2,$3,$4) revision,clock_timestamp() now',[actor,c.caseId,c.expectedRevision,c.value]);
  if(rows[0].revision===null)throw new Fault(412,'REVISION_CONFLICT','Der Fall wurde geändert. Bitte Zuständigkeiten mit dem aktuellen Stand vergleichen.');
  return {receipt:{caseId:c.caseId,mutationId:c.mutationId,status:'committed' as const,revision:rows[0].revision,committedAt:rows[0].now.toISOString()},eventType:'case.changed',event:{caseId:c.caseId,revision:rows[0].revision}};
 });}
};}
