import {careLinkedRead} from './care-linked-read.ts';
import {careModuleSelection} from '@betreuungsbuero/contracts/care-form';
import type {Pool,PoolClient} from 'pg';
import {careReference} from '@betreuungsbuero/contracts/care';
import {Fault} from '@betreuungsbuero/contracts';
import {careSection,type CarePage,type CareRecord,type CareHistory} from '@betreuungsbuero/contracts/care';
import {requireCaseGrant} from '@betreuungsbuero/application/access';
import {at,object,text,monthlyTotals} from '@betreuungsbuero/domain/care-derived';
export async function careRead(pool:Pool|PoolClient,actor:string,id:string,sid:string,entry:string,cursor:number):Promise<CarePage>{
  const spec=careSection(sid),editing=!spec.list||!!entry;
  // PostgreSQL projects the requested section, never sends the case blob to the client.
  const {rows}=await pool.query(`SELECT c.title,c.revision,a.can_write,CASE WHEN f.is_list THEN public.poc_care_collection(c.data,f.section) ELSE c.data#>f.path END AS selected,CASE WHEN f.is_list THEN jsonb_typeof(public.poc_care_collection(c.data,f.section))<>'array' ELSE jsonb_typeof(c.data#>f.path)<>'object' END AS unsupported,
    CASE WHEN f.section IN ('income','expenses') THEN jsonb_build_object(
    'income',(SELECT jsonb_agg(jsonb_build_object('monthly',v->'monthly','source',v->'source','__sfFinanceMonthlyTwelfths',v->'__sfFinanceMonthlyTwelfths')) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(c.data#>'{livelihood,income}')='array' THEN c.data#>'{livelihood,income}' ELSE '[]' END) v),
    'expenses',(SELECT jsonb_agg(jsonb_build_object('monthly',v->'monthly','source',v->'source','__sfFinanceMonthlyTwelfths',v->'__sfFinanceMonthlyTwelfths')) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(c.data#>'{livelihood,expenses}')='array' THEN c.data#>'{livelihood,expenses}' ELSE '[]' END) v),
    'unsupported',coalesce(jsonb_typeof(c.data#>'{livelihood,income}'),'array')<>'array' OR coalesce(jsonb_typeof(c.data#>'{livelihood,expenses}'),'array')<>'array') END AS amounts
    FROM public.poc_care_fields f CROSS JOIN public.poc_cases c JOIN public.poc_access a ON a.case_id=c.id AND a.actor=$1 WHERE c.id=$2 AND f.section=$3 AND public.poc_catalog_case(c.id)`,[actor,id,sid]);
  requireCaseGrant(rows[0]);const r=rows[0],selected=r.selected;
  if(r.unsupported||selected!==null&&selected!==undefined&&(spec.list?!Array.isArray(selected):typeof selected!=='object'||Array.isArray(selected)))throw new Fault(503,'CARE_DATA_UNSUPPORTED','Der gespeicherte Bereich hat ein nicht unterstütztes Format. Er wurde nicht verändert.');
  const list:unknown[]=spec.list?(selected??[]):[];const match=careReference(entry)?list.flatMap((v,i)=>object(v).__sfCareIdentity===entry.slice(4)?[i]:[]):[];
  if(careReference(entry)&&match.length!==1)throw new Fault(match.length?503:404,match.length?'CARE_DATA_UNSUPPORTED':'NOT_FOUND','Der Eintrag ist nicht eindeutig verfügbar.');
  const index=careReference(entry)?match[0]:Number(entry),raw=spec.list?(entry==='new'?{}:editing?list[index]:null):selected??{};
  if(editing&&(raw===undefined||raw===null||typeof raw!=='object'||Array.isArray(raw)))throw new Fault(404,'NOT_FOUND','Der Eintrag ist nicht verfügbar.');
  const source=object(raw);
  if(editing&&spec.list&&source.__sfCareIdentity!==undefined&&(!careReference(`ref:${source.__sfCareIdentity}`)||list.filter(v=>object(v).__sfCareIdentity===source.__sfCareIdentity).length!==1))throw new Fault(503,'CARE_DATA_UNSUPPORTED','Die interne Eintragskennung ist nicht eindeutig. Der Bestand wurde nicht verändert.');
  const known=new Set(spec.fields.map(f=>f.key.split('.')[0]));
  const record:CareRecord|null=editing?{entry,legacyId:typeof source.id==='string'?source.id:null,
    ...(careReference(`ref:${source.__sfCareIdentity}`)?{identity:String(source.__sfCareIdentity)}:{}),
    ...(sid==='expenses'&&source.source==='schuldenregulierung'?{readOnlyReason:'Diese Rate wird in der Schuldenregulierung verwaltet.'}:{}),
    values:Object.fromEntries(spec.fields.map(f=>[f.key,f.kind==='modules'?careModuleSelection(at(source,f.key.split('.')),f.choices!):at(source,f.key.split('.'))??null])),
    origins:Object.fromEntries(spec.fields.flatMap(f=>{const o=object(object(source.__sfCareOrigins)[f.key]);return typeof o.source==='string'?[[f.key,{source:o.source}]]:[];})),
    extraFields:Object.keys(source).filter(k=>!known.has(k)&&!['id','createdAt','updatedAt'].includes(k)&&!k.startsWith('__sfCare')).length}:null;
  const items=editing?[]:list.slice(cursor,cursor+25).map((v:unknown,i:number)=>({entry:careReference(`ref:${object(v).__sfCareIdentity}`)&&list.filter(x=>object(x).__sfCareIdentity===object(v).__sfCareIdentity).length===1?`ref:${object(v).__sfCareIdentity}`:String(cursor+i),label:spec.fields.map(f=>text(at(v,f.key.split('.')))).filter(Boolean).slice(0,3).join(' · ').slice(0,240)||`Eintrag ${cursor+i+1}`}));
  return {...(sid==='planning'&&editing?{linkedEntries:await careLinkedRead(pool,actor,id,source)}:{}),caseId:id,title:r.title,revision:r.revision,canWrite:r.can_write&&!record?.readOnlyReason,...(r.amounts?{totals:r.amounts.unsupported?{income:null,expenses:null,available:null}:monthlyTotals(r.amounts.income??[],r.amounts.expenses??[])}:{}),section:sid,record,items,total:list.length,next:!editing&&cursor+25<list.length?String(cursor+25):null};
}
export async function careHistory(pool:Pool,actor:string,id:string,section:string,before:number):Promise<CareHistory[]>{
  // Keep unknown/large historical extras in PostgreSQL. Only reviewed changed fields leave it.
  const fields=careSection(section).fields.map(f=>({key:f.key,path:f.key.split('.')}));
  const {rows}=await pool.query(`SELECT h.revision,h.at,h.actor,h.action,h.entry,h.source,
    coalesce((SELECT jsonb_object_agg(f.key,jsonb_build_object('before',h.before_value#>f.path,'after',h.after_value#>f.path))
    FROM jsonb_to_recordset($5::jsonb) AS f(key text,path text[]) WHERE h.before_value#>f.path IS DISTINCT FROM h.after_value#>f.path),'{}') AS changes
    FROM public.poc_care_history h JOIN public.poc_access a ON a.case_id=h.case_id AND a.actor=$1
    WHERE h.case_id=$2 AND h.section=$3 AND ($4=0 OR h.revision<$4) AND public.poc_catalog_case(h.case_id) ORDER BY h.revision DESC LIMIT 10`,[actor,id,section,before,JSON.stringify(fields)]);
  await careRead(pool,actor,id,section,'',0);return rows.map(r=>({...r,at:r.at.toISOString()}));
}
