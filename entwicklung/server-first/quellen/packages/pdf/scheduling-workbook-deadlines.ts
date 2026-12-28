import type {SchedulingWorkbook} from '@betreuungsbuero/contracts/scheduling-workbook';
import type {officeWorkbookTemplate} from './office-workbook-template.ts';import {officeWorkbookValues} from './office-workbook-values.ts';
export function schedulingDeadlineSheet(template:Awaited<ReturnType<typeof officeWorkbookTemplate>>,model:SchedulingWorkbook){
 const w=template.add(9,'Fristen','schedule-deadlines'),{text,day}=officeWorkbookValues(template.dates),sources=new Map(model.sources.map(s=>[s.id,s]));
 text(w,2,2,'Organisationsstand '+model.revision);
 text(w,3,1,'Zusatzansicht derselben gespeicherten Fristen/Wiedervorlagen. Nicht gespeicherte historische Kategorien, Verfahren, Institutionen und Bescheiddaten bleiben leer. Serienausnahmen: Zusatzblatt.');
 text(w,4,1,'Fallkennung');text(w,4,10,'Erinnerung: ganze Tage vor Fälligkeit');
 ['Art','Kennung','Quelle','Beginn / Erinnerungsbezug','Zeitzone','Erinnerung: Minuten vorher','Erinnerungsuhrzeit','Zeitwahl','Fällig um'].forEach((label,i)=>text(w,4,14+i,label));
 let row=5;for(const {entry:e} of model.records){const v=e.value;if(v.kind!=='deadline'&&v.kind!=='followup')continue;const n=row++,r=v.recurrence;
  text(w,n,1,v.caseId);text(w,n,2,v.title);day(w,n,7,v.endDate);
  if(r){const unit={daily:'Tag(en)',weekly:'Woche(n)',monthly:'Monat(en)',yearly:'Jahr(en)'}[r.freq];text(w,n,8,`Alle ${r.interval} ${unit}${r.count?' · '+r.count+' Vorkommen':''}${r.until?' · bis '+r.until:''}`);}
  // A day offset is meaningful only when the stored reminder anchor is the
  // due date. Never round a sub-day reminder or infer an absent due date.
  if(v.reminderMinutes!==null&&v.endDate&&(!v.startDate||v.startDate===v.endDate)&&v.reminderMinutes%1440===0)w.set(n,10,String(v.reminderMinutes/1440),true);
  text(w,n,11,v.priority==='high'?'Hoch':'Normal');text(w,n,12,{open:'offen',done:'erledigt',cancelled:'abgesagt'}[v.status]);text(w,n,13,v.description);text(w,n,14,v.kind==='deadline'?'Frist':'Wiedervorlage');text(w,n,15,e.id);text(w,n,16,sources.get(e.sourceId)?.name??e.sourceId);day(w,n,17,v.startDate||v.endDate);text(w,n,18,v.timeZone);if(v.reminderMinutes!==null)w.set(n,19,String(v.reminderMinutes),true);text(w,n,20,v.reminderTime);text(w,n,21,v.disambiguation);text(w,n,22,v.endTime);
 }
}
