import type {Pool} from 'pg';
import type {FinanceQuery} from '@betreuungsbuero/contracts/finance-query';
import {decimal,debtTotals} from '@betreuungsbuero/domain/finance-ledger';
export async function debtOverview(pool:Pool,actor:string,query:FinanceQuery,after:string){
  const [caseCursor='',rowCursor='0']=after.split(':');
  const result=await pool.query(`SELECT c.id,c.title,c.revision,d.row,d.n::int
    FROM poc_cases c JOIN poc_access a ON a.case_id=c.id AND a.actor=$1
    CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(c.data->'schuldenregulierung')='array' THEN c.data->'schuldenregulierung' ELSE '[]' END) WITH ORDINALITY d(row,n)
    WHERE public.poc_catalog_case(c.id) AND (c.id>NULLIF($2,'')::uuid OR c.id=NULLIF($2,'')::uuid AND d.n>$3 OR $2='')
      AND ($4='' OR strpos(lower(coalesce(c.title,'')||' '||coalesce(d.row->>'glaeubiger','')||' '||coalesce(d.row->>'aktenzeichen','')),lower($4))>0)
      AND ($5='' OR d.row->>'status'=$5) AND ($6='' OR lower(coalesce(d.row->>'kategorie',''))=lower($6))
      AND ($7='' OR left(d.row->>'forderungsbeginn',5)=$7||'-')
    ORDER BY c.id,d.n LIMIT 26`,[actor,caseCursor,Number(rowCursor),query.q,query.status,query.category,query.year]);
  const more=result.rows.length>25,rows=result.rows.slice(0,25);
  return {items:rows.map(r=>({caseId:r.id,title:r.title,revision:r.revision,entry:`${r.n-1}@${r.revision}`,creditor:String(r.row.glaeubiger??''),status:String(r.row.status??''),reference:String(r.row.aktenzeichen??''),totals:Object.fromEntries(Object.entries(debtTotals(r.row)).map(([k,v])=>[k,v===null?null:decimal(v)]))})),next:more?`${rows.at(-1).id}:${rows.at(-1).n}`:null};
}
