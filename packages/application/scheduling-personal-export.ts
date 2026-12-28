import {Fault} from '@betreuungsbuero/contracts';import {scheduleInvalid,type ScheduleSource} from '@betreuungsbuero/contracts/scheduling';
import type {SchedulePersonalState,SchedulePersonalHistory,SchedulePersonalExport} from '@betreuungsbuero/contracts/scheduling-personal-export';
import type {SchedulingHistoryBudget} from './scheduling-workbook-history.ts';
type Reader={personalState?(actor:string):Promise<SchedulePersonalState>;personalHistory?(actor:string,before?:number):Promise<SchedulePersonalHistory[]>};
const conflict=()=>new Fault(412,'REVISION_CONFLICT','Die persönlichen Quelleneinstellungen wurden geändert oder sind nicht vollständig lesbar.');
export async function schedulingWorkbookPersonal(repo:Reader,actor:string,sources:(ScheduleSource&{selected:boolean})[],revision:number,budget:SchedulingHistoryBudget):Promise<SchedulePersonalExport>{
 if(!repo.personalState||!repo.personalHistory)throw new Fault(503,'SCHEDULING_UNAVAILABLE','Der Export persönlicher Quelleneinstellungen ist nicht eingerichtet.');
 const state=await repo.personalState(actor),known=new Map(sources.map(s=>[s.id,s])),preferences=new Set<string>(),defaults=new Set<string>();
 if(!Array.isArray(state.preferences)||state.preferences.length>500||!Array.isArray(state.defaults)||state.defaults.length>2)throw conflict();
 for(const p of state.preferences){if(!known.has(p.sourceId)||preferences.has(p.sourceId)||typeof p.enabled!=='boolean'||known.get(p.sourceId)!.selected!==p.enabled)throw conflict();preferences.add(p.sourceId);}
 const validChoice=(v:unknown)=>!!v&&typeof v==='object'&&['event','task'].includes((v as any).kind)&&known.get((v as any).sourceId)?.kind===(v as any).kind;
 for(const d of state.defaults){const s=known.get(d.sourceId);if(!s||!validChoice(d)||defaults.has(d.kind)||d.available!==(s.enabled&&s.writable&&s.selected))throw conflict();defaults.add(d.kind);}
 const add=(value:unknown)=>{budget.bytes+=Buffer.byteLength(JSON.stringify(value));if(budget.bytes>4194304)throw scheduleInvalid('Der ausgewählte Gesamtverlauf überschreitet 4 MiB. Es wird keine verkürzte Mappe ausgegeben.');};add(state);
 const history:SchedulePersonalHistory[]=[];let before=0;for(;;){const page=await repo.personalHistory(actor,before);if(!Array.isArray(page)||page.length>50)throw conflict();if(!page.length)break;for(const e of page){
  if(e.actor!==actor||!known.has(e.sourceId)||!Number.isSafeInteger(e.revision)||e.revision<1||e.revision>revision||before&&e.revision>=before||typeof e.at!=='string'||!Number.isFinite(Date.parse(e.at))||!Number.isSafeInteger(e.omittedUnknownFields)||e.omittedUnknownFields<0)throw conflict();
  if(e.action==='preference'){if(typeof e.after!=='boolean'||e.before!==null&&typeof e.before!=='boolean')throw conflict();}else if(e.action==='default'){if(!validChoice(e.after)||(e.after as any).sourceId!==e.sourceId||e.before!==null&&(!validChoice(e.before)||(e.before as any).kind!==(e.after as any).kind))throw conflict();}else throw conflict();
  if(++budget.events>10000)throw scheduleInvalid('Höchstens 10.000 Verlaufsereignisse je Arbeitsmappe.');add(e);history.push(e);before=e.revision;
 }}
 return {actor,preferences:state.preferences,defaults:state.defaults,history};
}
