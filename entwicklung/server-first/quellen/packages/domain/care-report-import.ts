import {careInvalid,careSection,isCareReport} from '@betreuungsbuero/contracts/care';
import {documentationDay} from './report-day.ts';

type Row=Record<string,unknown>;
// These four coordinate templates and the free letter already have a
// report-source reader in AP20. Other rows remain in verified AP10 evidence.
export const embeddedPdfReports=new Set(['free_document','death_notice_court','funeral_directive','care_extension','care_suggestion']);
const plain=(v:unknown):v is Row=>!!v&&typeof v==='object'&&!Array.isArray(v);
const invalid=()=>careInvalid('Die alten Berichtsfelder sind nicht eindeutig. Bitte die ursprünglichen Fassungen vergleichen.');
function equal(a:unknown,b:unknown):boolean{
 if(a===b)return true;
 if(Array.isArray(a)&&Array.isArray(b))return a.length===b.length&&a.every((v,i)=>equal(v,b[i]));
 return plain(a)&&plain(b)&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&equal(a[k],b[k]));
}
// Combine disjoint fields only. An individual cell including its review
// metadata is atomic. Never synthesize a value from conflicting editions.
function combine(a:Row,b:Row,containers:string[]=[]){
 const out={...a};
 for(const [k,v] of Object.entries(b)){
  if(!Object.hasOwn(a,k))Object.defineProperty(out,k,{value:v,enumerable:true,writable:true,configurable:true});
  else if(containers.includes(k)&&plain(a[k])&&plain(v))out[k]=combine(a[k] as Row,v);
  else if(!equal(a[k],v))throw invalid();
 }
 return out;
}
export function importedReport(name:string,value:unknown,other?:unknown):Row{
 const section='report-'+name;
 function normalize(raw:unknown){
  if(!plain(raw))throw invalid();
  const report=structuredClone(raw);
  if(!isCareReport(section))return report;
  if(Object.hasOwn(report,'__sfCareOrigins'))throw careInvalid('Die Quelle enthält interne Herkunftsangaben. Bitte vor der Übernahme prüfen.');
  const fields=report.fields??{},meta=report.meta??{};
  if(!plain(fields)||!plain(meta))throw invalid();
  if(report.fields===null)delete report.fields;
  if(report.meta===null)delete report.meta;
  for(const field of careSection(section).fields){
   const key=field.key;
   if(key.startsWith('meta.')||key.includes('.')||!Object.hasOwn(fields,key))continue;
   const cell=fields[key];
   if(plain(cell))continue;
   if(cell!==null&&typeof cell!=='string'&&typeof cell!=='number')throw invalid();
   // An explicitly empty scalar might be a deliberate deletion. Protect it.
   fields[key]={value:cell,source:'manual',...(cell===null||cell===''?{cleared:true}:{})};
  }
  for(const key of ['periodFrom','periodTo']){
   const raw=meta[key];
   if(raw===undefined||raw===null||raw==='')continue;
   const day=documentationDay(raw);
   if(!day)throw careInvalid('Der gespeicherte Berichtszeitraum enthält kein eindeutiges Datum.');
   meta[key]=day;
  }
  return report;
 }
 const result=other===undefined?normalize(value):combine(normalize(value),normalize(other),['fields','meta']);
 const meta=result.meta;
 if(isCareReport(section)&&plain(meta)&&meta.periodFrom&&meta.periodTo&&String(meta.periodFrom)>String(meta.periodTo))
  throw careInvalid('Das Ende des alten Berichtszeitraums liegt vor dem Beginn.');
 return result;
}
