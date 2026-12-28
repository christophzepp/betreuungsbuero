import {orderOccurrences,singleDrafts} from './finance-order-series.ts';
import type {Pool} from 'pg';
import {Fault} from '@betreuungsbuero/contracts';
import type {BankOrderRepository} from '@betreuungsbuero/application/finance-orders';
import {commitMutation} from './mutation.ts';
import type {BankOrder} from '@betreuungsbuero/contracts/finance-orders';
import type {PaymentDraft} from '@betreuungsbuero/contracts/finance-payment';
import {financeInvalid} from '@betreuungsbuero/contracts/finance';
import {financeState} from './finance-read.ts';
// Keep the explicit batch choice in the immutable order payload. Older multi-item
// orders stay on their original path even after the account switches providers.
function unpack(id:string,items:(PaymentDraft&{fintsBatch?:string})[]){
 if(!items.some(p=>Object.hasOwn(p,'fintsBatch')))return {payments:items};
 if(!items.every(p=>p.fintsBatch===id))throw financeInvalid('Zuordnung zum Sammelauftrag prüfen.');
 return {batch:true as const,payments:items.map(({fintsBatch:_,...p})=>p)};
}
async function readOrders(pool:Pool,actor:string,id:string,after:string,exact?:string):Promise<BankOrder[]>{
 await financeState(pool,actor,id,'accounts');
 const {rows}=await pool.query(`SELECT o.*,c.revision, match.booking, (o.provider_key LIKE 'fints:%' OR EXISTS (
   SELECT 1 FROM jsonb_array_elements(c.data->'banks') b
   WHERE b->>'__sfCareIdentity'=o.account_id::text AND coalesce(b->>'fintsIban','')<>''
 )) AS direct FROM poc_bank_orders o JOIN poc_cases c ON c.id=o.case_id
 JOIN poc_access a ON a.case_id=c.id AND a.actor=$1 JOIN poc_bank_grants b ON b.actor=a.actor AND b.can_view
 LEFT JOIN public.poc_bank_order_matches($1,$2) match ON match.order_id=o.id
 WHERE o.case_id=$2 AND ($3::uuid IS NULL OR o.id>$3) AND ($4::uuid IS NULL OR o.id=$4)
 ORDER BY o.id LIMIT 25`,[actor,id,after||null,exact??null]);
 return rows.map(r=>({id:r.id,caseId:r.case_id,account:'ref:'+r.account_id,revision:r.revision,state:r.state,
   ...unpack(r.id,r.payments),...(r.booking?{booking:r.booking}:{}),providerId:r.provider_id,note:r.note,...(r.direct||r.payments[0]?.fintsBatch?{direct:true}:{})}));
}
export function bankOrderRepository(pool:Pool):BankOrderRepository{return {
 list:(actor,id,after)=>readOrders(pool,actor,id,after),
 async get(actor,id,order){
  const [row]=await readOrders(pool,actor,id,'',order);
  if(!row)throw new Fault(404,'NOT_FOUND','Zahlungsauftrag nicht gefunden.');
  return row;
 },
 async change(actor,c,token){
  // Replays must still have bank/pay rights, not merely access to the case.
  const s=await financeState(pool,actor,c.caseId,'accounts'),g=await pool.query('SELECT can_pay FROM poc_bank_payment_grants WHERE actor=$1',[actor]);if(!s.can_write||!s.bank_manage||!g.rows[0]?.can_pay)throw new Fault(403,'WRITE_FORBIDDEN','Für Zahlungsaufträge fehlt die Berechtigung.');
  return commitMutation(pool,{actor,caseId:c.caseId,mutationId:c.mutationId,operation:'finance.order.v1',payload:[c]},async db=>{
   let revision=c.expectedRevision;
   let occurrences=orderOccurrences(c);
   if(c.action==='create'&&c.payments.length>1){
    const a=await db.query(`SELECT data->'banks'->public.poc_care_index(data->'banks',$2) AS account
     FROM public.poc_cases WHERE id=$1 AND revision=$3`,[c.caseId,c.account,c.expectedRevision]);
    const account=a.rows[0]?.account;
    if(c.batch){
     if(!account?.fintsIban||account.fintsIban!==c.payments[0].debtorIban)
      throw financeInvalid('Für den Sammelauftrag bitte zuerst das ausgewählte Konto über FinTS verbinden.');
    }else if(account?.fintsIban||account?.providerKey?.startsWith('fints:'))occurrences=singleDrafts(occurrences);
   }
   for(const occurrence of occurrences){
    const items=occurrence.batch?occurrence.payments.map(p=>({...p,fintsBatch:occurrence.id.toLowerCase()})):occurrence.payments;
    revision=(await db.query('SELECT public.poc_bank_order_change($1,$2,$3,$4,$5,$6,$7,$8,$9) revision',[actor,c.caseId,revision,occurrence.id,c.action,c.account,JSON.stringify(items),occurrence.note,token??null])).rows[0].revision;
    if(!revision)throw new Fault(412,'REVISION_CONFLICT','Der Fall wurde inzwischen geändert. Zahlungsauftrag erneut prüfen.');
   }
   return {receipt:{caseId:c.caseId,mutationId:c.mutationId,revision,status:'committed' as const,committedAt:new Date().toISOString(),operation:'finance.order.v1' as const,section:'orders',entry:c.id,orderId:c.id,...(token?{claimToken:token}:{})},eventType:'case.finance.changed',event:{caseId:c.caseId,revision,section:'orders'}};
  });
 },
 async claimed(actor,id,order,token){const {rows}=await pool.query(`SELECT o.id,o.provider_key,o.payments FROM poc_bank_orders o JOIN poc_bank_bindings b ON b.provider_key=o.provider_key AND b.case_id=o.case_id AND b.account_id=o.account_id JOIN poc_access a ON a.case_id=o.case_id AND a.actor=$1 AND a.can_write JOIN poc_bank_grants g ON g.actor=a.actor AND g.can_view AND g.can_manage JOIN poc_bank_payment_grants p ON p.actor=a.actor AND p.can_pay WHERE o.case_id=$2 AND o.id=$3 AND o.claim_token=$4 AND o.submitted_by=$1 AND o.state='unknown'`,[actor,id,order,token]);return rows[0]?{providerAccountKey:rows[0].provider_key,...unpack(rows[0].id,rows[0].payments)}:null;},
 async finish(id,order,token,providerId){await pool.query('SELECT public.poc_bank_order_finish($1,$2,$3,$4)',[id,order,token,providerId]);},
};}
