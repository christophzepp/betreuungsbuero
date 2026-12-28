import type {Pool} from 'pg';
import {Fault} from '@betreuungsbuero/contracts';
import {financeTemplateData} from '@betreuungsbuero/domain/finance-template';
import {financeState} from './finance-read.ts';
export async function financeTemplate(pool:Pool,actor:string,caseId:string,snapshotId:string){
 await financeState(pool,actor,caseId);const {rows}=await pool.query('SELECT s.*,s.day::text AS day_text FROM poc_finance_snapshots s JOIN poc_access a ON a.case_id=s.case_id AND a.actor=$1 WHERE s.case_id=$2 AND s.id=$3 AND (NOT s.data ? \'bankPeriod\' OR public.poc_bank_report_visible($1,s.case_id))',[actor,caseId,snapshotId]);
 if(!rows[0])throw new Fault(404,'NOT_FOUND','Schnappschuss nicht verfügbar.');const r=rows[0];
 return financeTemplateData({snapshotId,caseId,sourceRevision:r.revision,day:r.day_text,title:String(r.data.title??r.label)},r.data);
}
