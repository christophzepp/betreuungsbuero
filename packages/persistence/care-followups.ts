import type {Pool,PoolClient} from 'pg';
import {Fault} from '@betreuungsbuero/contracts';
import {careSection,careReference,type CarePage} from '@betreuungsbuero/contracts/care';
import {requireCaseGrant} from '@betreuungsbuero/application/access';
import {object} from '@betreuungsbuero/domain/care-derived';
export async function careFollowUpRead(pool:Pool|PoolClient,actor:string,id:string,section:string,entry:string,cursor:number):Promise<CarePage>{
 const meta=(await pool.query('SELECT c.title,c.revision,a.can_write FROM poc_cases c JOIN poc_access a ON a.case_id=c.id AND a.actor=$1 WHERE c.id=$2 AND public.poc_catalog_case(c.id)',[actor,id])).rows[0];requireCaseGrant(meta);const spec=careSection(section);
 if(entry){if(entry!=='new'&&!careReference(entry))throw new Fault(422,'INVALID_INPUT','Bitte die feste Eintragskennung verwenden.');const r=entry==='new'?{}:(await pool.query('SELECT f.data FROM poc_care_followups f JOIN poc_access a ON a.case_id=f.case_id AND a.actor=$1 WHERE f.case_id=$2 AND f.section=$3 AND f.id=$4',[actor,id,section,entry.slice(4)])).rows[0]?.data;if(!r)throw new Fault(404,'NOT_FOUND','Der Folgeeintrag ist nicht verfügbar.');
  return {caseId:id,title:meta.title,revision:meta.revision,canWrite:meta.can_write&&!r.__sfFinanceSource,section,items:[],total:0,next:null,record:{entry,legacyId:r.id??null,...(r.__sfCareIdentity?{identity:r.__sfCareIdentity}:{}),values:Object.fromEntries(spec.fields.map(f=>[f.key,r[f.key]??null])),origins:object(r.__sfCareOrigins) as Record<string,{source:string}>,extraFields:Object.keys(r).filter(k=>!spec.fields.some(f=>f.key===k)&&!k.startsWith('__sfCare')&&!['id','createdAt','updatedAt'].includes(k)).length}};
 }
 const total=(await pool.query('SELECT count(*)::int n FROM poc_care_followups f JOIN poc_access a ON a.case_id=f.case_id AND a.actor=$1 WHERE f.case_id=$2 AND f.section=$3',[actor,id,section])).rows[0].n;
 const rows=(await pool.query(`SELECT f.id,left(f.data->>'title',240) label FROM poc_care_followups f JOIN poc_access a ON a.case_id=f.case_id AND a.actor=$1 WHERE f.case_id=$2 AND f.section=$3 ORDER BY f.id LIMIT 25 OFFSET $4`,[actor,id,section,cursor])).rows;
 return {caseId:id,title:meta.title,revision:meta.revision,canWrite:meta.can_write,section,record:null,items:rows.map(r=>({entry:'ref:'+r.id,label:r.label})),total,next:cursor+25<total?String(cursor+25):null};
}
