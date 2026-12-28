import {fileMatch} from './finance-file-match.ts';
import {financeState} from './finance-read.ts';
import {createHash} from 'node:crypto';
import type {Pool} from 'pg';
import {Fault} from '@betreuungsbuero/contracts';
import type {StatementCommand} from '@betreuungsbuero/contracts/finance-statement';
import type {FinanceReceipt} from '@betreuungsbuero/contracts/finance';
import {parseStatement} from '@betreuungsbuero/domain/finance-statement';
import {commitMutation} from './mutation.ts';
export async function importStatement(pool:Pool,actor:string,c:StatementCommand){
 const state=await financeState(pool,actor,c.caseId,'accounts');if(!state.can_write||!state.bank_manage)throw new Fault(403,'WRITE_FORBIDDEN','Für Kontoauszüge fehlt die Berechtigung.');
 const digest=createHash('sha256').update(c.text).digest('hex');
 return commitMutation(pool,{actor,caseId:c.caseId,mutationId:c.mutationId,operation:'finance.statement.v1',payload:[{...c,text:digest}]},async db=>{
  if(state.revision!==c.expectedRevision)throw new Fault(412,'REVISION_CONFLICT','Der Fall wurde geändert. Bitte Auszug erneut prüfen.');
  const s=parseStatement(c.text),matched=await fileMatch(db,actor,c,s,state.data),r=(await db.query('SELECT public.poc_finance_statement($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) revision',[actor,c.caseId,c.expectedRevision,c.entry,c.mutationId,digest,s.format,c.text,s.iban,JSON.stringify(matched.rows)])).rows[0];
  if(!r.revision)throw new Fault(412,'REVISION_CONFLICT','Der Fall wurde inzwischen geändert. Bitte Auszug und Kontozuordnung erneut prüfen.');
  if(matched.links.length)await db.query('SELECT public.poc_bank_file_link($1,$2,$3,$4,$5,$6,$7)',
    [actor,c.caseId,c.entry,r.revision,digest,JSON.stringify(matched.links),JSON.stringify(s.transactions)]);
  const receipt:FinanceReceipt={caseId:c.caseId,mutationId:c.mutationId,revision:r.revision,status:'committed',operation:'finance.statement.v1',section:'accounts',entry:c.entry,committedAt:new Date().toISOString()};
  return {receipt,eventType:'case.finance.bank-synced',event:{caseId:c.caseId,revision:r.revision,section:'accounts'}};
 });
}
