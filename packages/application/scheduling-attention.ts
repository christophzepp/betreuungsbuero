import {Fault} from '@betreuungsbuero/contracts';
import {scheduleQuery} from '@betreuungsbuero/contracts/scheduling';
import {deadlineAttention} from '@betreuungsbuero/domain/scheduling-recurrence';
import type {ScheduleRepository} from './scheduling-types.ts';

type AttentionRow={id:string;caseId:string;title:string;day:string;due:string;critical:boolean;after:string;role?:'responsible'|'deputy'};
export async function schedulingAttention(repo:ScheduleRepository,actor:string,today:string,caseId='',office=false,offset=0){
 if(!Number.isSafeInteger(offset)||offset<0||offset>99990||offset%30)throw new Fault(422,'INVALID_INPUT','Ungültige Warnungsseite.');
 const q=scheduleQuery({from:today,through:today,caseId,kind:'deadline',after:''});
 const rows:AttentionRow[]=[];
 let overdue=0,due=0,advance=0,critical=0,issues=0,revision:number|undefined,pages=0;
 do{
  const page=await repo.read(actor,q);
  if(revision===undefined)revision=page.revision;
  if(page.revision!==revision||++pages>1000||page.next&&page.next<=q.after)
   throw new Fault(409,'SCHEDULING_CONFLICT','Fristenübersicht erneut öffnen.');
  const available=new Set(page.sources.filter(s=>s.enabled&&s.selected).map(s=>s.id));
  const entries=page.entries.filter(e=>!e.deleted&&e.value.kind==='deadline'&&(!office||e.officeDeadline)&&available.has(e.sourceId));
  const roles=await repo.warningRoles?.(actor,entries.map(e=>e.id));
  for(const entry of entries){
   for(const o of deadlineAttention(entry,today,()=>issues++)){
    const plan=o.value.warnings,role=roles?.get(entry.id);
    if(plan?.recipients==='assigned'&&(!role||role==='deputy'&&plan.substituteFrom&&
       (today<plan.substituteFrom||today>plan.substituteThrough!)))continue;
    const end=o.value.endDate;
    if(end<today)overdue++;else if(end===today)due++;else advance++;
    if(plan?.critical)critical++;
    const row={id:o.id,caseId:o.value.caseId,title:o.value.title,day:o.day,due:end,critical:!!plan?.critical,role,after:q.after};
    if(rows.length>=100000)throw new Fault(422,'INVALID_INPUT','Bitte die Fristenübersicht auf einen Fall eingrenzen.');
    rows.push(row);
   }
  }
  q.after=page.next??'';
 }while(q.after);
 rows.sort((a,b)=>Number(b.critical)-Number(a.critical)||a.due.localeCompare(b.due));
 const visible=rows.slice(offset,offset+30);
 const names=await repo.caseLabels?.(actor,[...new Set(visible.map(r=>r.caseId).filter(Boolean))]);
 return {rows:visible,names,overdue,due,advance,critical,issues,today,caseId,office,offset};
}
