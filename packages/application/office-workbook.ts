import {officeWorkbookFieldHistory} from './office-field-history.ts';
import type {OfficeFieldHistoryEntry} from '@betreuungsbuero/contracts/office-field-history';
import {officeWorkbookHistory} from './office-workbook-history.ts';
import {Fault} from '@betreuungsbuero/contracts';
import {officeInvalid,type OfficeKind,type OfficePage,type OfficeItem} from '@betreuungsbuero/contracts/office';
import {officeWorkbookKinds,type OfficeWorkbook,type OfficeWorkbookRecord} from '@betreuungsbuero/contracts/office-workbook';
import {officeTotals} from '@betreuungsbuero/domain/office';
type OfficeWorkbookReader={fieldHistory?(actor:string,id:string,before?:number):Promise<OfficeFieldHistoryEntry[]>;removed?(actor:string,kind:OfficeKind):Promise<OfficePage>;all(actor:string,kind:OfficeKind):Promise<OfficePage>;detail(actor:string,id:string):Promise<OfficeWorkbookRecord>;history(actor:string,id:string,before?:number):Promise<OfficeWorkbookRecord['history']>};
export async function officeWorkbookSnapshot(repo:OfficeWorkbookReader,actor:string,kinds:OfficeKind[],includeFieldHistory=false,includeRemoved=false):Promise<OfficeWorkbook>{
 if(typeof includeFieldHistory!=='boolean'||typeof includeRemoved!=='boolean')throw officeInvalid();
 if(includeRemoved&&!repo.removed)throw new Fault(503,'FINANCE_UNAVAILABLE','Die Ausgabe entfernter Büroeinträge ist nicht eingerichtet.');
 const selected=officeWorkbookKinds(kinds),sections:OfficeWorkbook['sections']=[],monthly:Record<string,string>={},historyBudget={events:0,bytes:0};let revision:number|undefined;
 const conflict=()=>new Fault(412,'REVISION_CONFLICT','Der Bürostand wurde während der Arbeitsmappenausgabe geändert. Bitte erneut ausgeben.');
 const checkPage=(page:OfficePage)=>{revision??=page.revision;if(page.revision!==revision||page.next!==null)throw conflict();};
 async function records(items:OfficeItem[],kind:OfficeKind,deleted:boolean){
  const result:OfficeWorkbookRecord[]=[];
  for(const item of items){
   const detail=await repo.detail(actor,item.id);if(detail.revision!==revision||JSON.stringify(detail.item)!==JSON.stringify(item)||detail.item.value.kind!==kind||detail.item.deleted!==deleted)throw conflict();
   const history=await officeWorkbookHistory(repo,actor,item.id,revision!,historyBudget);if(JSON.stringify(history.slice(0,500))!==JSON.stringify(detail.history))throw conflict();
   const fieldHistory=includeFieldHistory?await officeWorkbookFieldHistory(repo,actor,item.id,kind,revision!,historyBudget):undefined;
   if(fieldHistory&&JSON.stringify(fieldHistory.map(({revision,actor,action,at})=>({revision,actor,action,at})))!==JSON.stringify(history))throw conflict();
   result.push({...detail,history,...(fieldHistory?{fieldHistory}:{})});
   if(kind==='budget'&&!deleted){const t=officeTotals([item]);monthly[item.id]=item.value.frequency==='einmalig'||item.legacy&&!item.value.monthly?'':item.value.direction==='einnahme'?t.monthlyIncome:t.monthlyExpense;}
  }
  return result;
 }
 for(const kind of selected){
  const page=await repo.all(actor,kind);checkPage(page);const removedPage=includeRemoved?await repo.removed!(actor,kind):undefined;if(removedPage)checkPage(removedPage);
  if(page.items.length+(removedPage?.items.length??0)>100)throw officeInvalid('Originalarbeitsmappe: höchstens 100 ausgewählte aktuelle und entfernte Einträge zusammen je Bürobereich.');
  const seen=new Set(page.items.map(item=>item.id));if(seen.size!==page.items.length)throw conflict();for(const item of removedPage?.items??[]){if(seen.has(item.id))throw conflict();seen.add(item.id);}
  sections.push({kind,grant:page.grant,records:await records(page.items,kind,false),...(removedPage?{removed:await records(removedPage.items,kind,true)}:{})});
 }
 return {...(includeFieldHistory?{fieldHistoryIncluded:true as const}:{}),...(includeRemoved?{removedIncluded:true as const}:{}),revision:revision!,sections,monthly,totals:officeTotals(sections.flatMap(s=>s.records.map(r=>r.item)))};
}
export async function officeWorkbookOutput(repo:OfficeWorkbookReader,actor:string,kinds:unknown,render:(m:OfficeWorkbook)=>Promise<Uint8Array>,includeFieldHistory=false,includeRemoved=false){
 const selected=officeWorkbookKinds(kinds),model=await officeWorkbookSnapshot(repo,actor,selected,includeFieldHistory,includeRemoved),bytes=await render(model),current=await officeWorkbookSnapshot(repo,actor,selected,includeFieldHistory,includeRemoved);
 if(JSON.stringify(current)!==JSON.stringify(model))throw new Fault(412,'REVISION_CONFLICT','Büroangaben oder Leserechte wurden vor Abschluss der Ausgabe geändert.');return bytes;
}
