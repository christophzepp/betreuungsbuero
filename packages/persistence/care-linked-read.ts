import type {Pool,PoolClient} from 'pg';
import {careLinkedSections} from '@betreuungsbuero/contracts/care-linked';
import {object,text,type Stored} from '@betreuungsbuero/domain/care-derived';
import {careInvalid} from '@betreuungsbuero/contracts/care';
export async function careLinkedRead(pool:Pool|PoolClient,actor:string,id:string,source:Stored){
 const links=source.linkedEntries;if(links===undefined)return [];if(!Array.isArray(links)||links.length>1000)throw careInvalid('Die ursprünglichen Verknüpfungen müssen gesondert geprüft werden.');
 const refs=links.map((link,i)=>{const r=object(link),kind=text(r.actionKind),section=text(r.targetSection)||(r.targetModule==='approval'?'approvals':kind.startsWith('health:')?kind.slice(7):kind.startsWith('subsistence:')?kind.slice(12):'');
  return {ordinal:i,section:Object.hasOwn(careLinkedSections,section)?section:'',identity:text(r.targetIdentity),legacyId:text(r.targetId),label:(text(r.title)||careLinkedSections[section]||'Ursprüngliche Verknüpfung').slice(0,500)};
 });
 const rows=(await pool.query(`SELECT x.ordinal,x.section,x.label,m.items FROM jsonb_to_recordset($3::jsonb) x(ordinal integer,section text,identity text,"legacyId" text,label text)
 JOIN poc_cases c ON c.id=$2 JOIN poc_access a ON a.case_id=c.id AND a.actor=$1 LEFT JOIN poc_care_fields f ON f.section=x.section
 LEFT JOIN LATERAL (SELECT jsonb_agg(jsonb_build_object('index',n-1,'identity',v->>'__sfCareIdentity')) items FROM jsonb_array_elements(CASE WHEN f.path[1]='followUps' THEN (SELECT coalesce(jsonb_agg(data ORDER BY id),'[]') FROM poc_care_followups WHERE case_id=c.id AND section=f.section) WHEN jsonb_typeof(c.data#>f.path)='array' THEN c.data#>f.path ELSE '[]' END) WITH ORDINALITY e(v,n)
 WHERE x.identity<>'' AND v->>'__sfCareIdentity'=x.identity OR x.identity='' AND x."legacyId"<>'' AND v->>'id'=x."legacyId") m ON true ORDER BY x.ordinal`,[actor,id,JSON.stringify(refs)])).rows;
 return rows.map(r=>({section:r.section,entry:r.items?.length===1?(r.items[0].identity?'ref:'+r.items[0].identity:String(r.items[0].index)):'',label:r.label,available:!!r.section&&r.items?.length===1}));
}
