import {validDay} from './values.ts';
import {careInvalid} from './care.ts';
export type CareDashboardQuery={kind:'contacts'|'overview';q:string;state:'active'|'archived'|'all';from:string;to:string;asOf:string;due:'all'|'overdue'|'soon'|'unknown';cursor:string};
export type CareDashboardRow={caseId:string;canWrite:boolean;title:string;fileNumber:string;court:string;authority:string;firstName:string;lastName:string;startDate:string;takeoverDate:string;reviewDate:string;nextAccountingDue:string;preliminaryOrderDate:string;homePlacement:string;lastContact:string|null;baseline:string|null;turnusDays:number|null;active:boolean;dueDate:string|null;remainingDays:number|null;changes:{type:string;handover:string}[]};
export type CareDashboardPage={items:CareDashboardRow[];total:number;next:string|null};
export function careDashboardQuery(q:URLSearchParams):CareDashboardQuery{
  const keys=['kind','q','state','from','to','asOf','due','cursor'];
  if([...q.keys()].some(k=>!keys.includes(k)||q.getAll(k).length!==1))throw careInvalid();
  const v={kind:q.get('kind')??'contacts',q:q.get('q')??'',state:q.get('state')??'active',from:q.get('from')??'',to:q.get('to')??'',asOf:q.get('asOf')??'',due:q.get('due')??'all',cursor:q.get('cursor')??''};
  if(!['contacts','overview'].includes(v.kind)||!['active','archived','all'].includes(v.state)||!['all','overdue','soon','unknown'].includes(v.due)||!validDay(v.asOf)||v.from&&!validDay(v.from)||v.to&&!validDay(v.to)||v.from&&v.to&&v.from>v.to||v.q.length>200||v.cursor.length>3000)throw careInvalid();
  return v as CareDashboardQuery;
}
