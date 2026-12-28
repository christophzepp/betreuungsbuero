import type {Pool,PoolClient} from 'pg';
import {randomUUID} from 'node:crypto';
import {Fault} from '@betreuungsbuero/contracts';
import type {BankReports} from '@betreuungsbuero/application/finance';
import {financeInvalid,type FinanceReceipt} from '@betreuungsbuero/contracts/finance';
import {normalizedIban} from '@betreuungsbuero/contracts/finance-bank';
import type {PreviewAccount} from '@betreuungsbuero/contracts/finance-bank-report';
import {collection} from '@betreuungsbuero/domain/finance-ledger';
import {financeTemplateData} from '@betreuungsbuero/domain/finance-template';
import {movement,inventoryOptions} from '@betreuungsbuero/domain/finance-bank-report';
import {financeState} from './finance-read.ts';
import {commitMutation} from './mutation.ts';

async function canRead(db:Pool|PoolClient,actor:string,id:string){
 const row=(await db.query('SELECT public.poc_bank_report_visible($1,$2) ok',[actor,id])).rows[0];
 if(!row.ok)throw new Fault(403,'WRITE_FORBIDDEN','Für diese Rechnungslegung ist die Einsicht in Bankdaten erforderlich.');
}
const stale=()=>new Fault(412,'REVISION_CONFLICT','Die Fallakte wurde geändert. Bitte den Zeitraum neu prüfen.');
export function bankReportRepository(pool:Pool):BankReports{return {
 async preview(actor,id,period,ids=[]){
  const state=await financeState(pool,actor,id,'accounts');
  await canRead(pool,actor,id);
  const accounts:PreviewAccount[]=collection(state.data,'accounts').filter(v=>v.providerKey&&v.__sfCareIdentity&&v.iban).map(v=>{
    const iban=normalizedIban(v.iban),institution=String(v.institution??'');
    return {id:String(v.__sfCareIdentity),iban,institution,holder:String(v.accountHolder??''),type:String(v.type??''),
      name:institution+' · '+iban,balance:String(v.balance??''),balanceDate:String(v.balanceDate??''),transactions:[],...movement([])};
  });
  const result={options:inventoryOptions(state.data),revision:state.revision,title:state.title,canWrite:state.can_write,accounts,documents:[]};
  if(!period)return result;
  const selected=ids.map(key=>{
   const a=accounts.find(a=>a.id===key);
   if(!a)throw financeInvalid('Dieses Konto gehört nicht zum gewählten Fall oder ist noch nicht verbunden.');
   return a;
  });
  const items=await pool.query(`SELECT b.account_id,t.data FROM poc_bank_bindings b JOIN poc_bank_transactions t USING(provider_key)
    WHERE b.case_id=$2 AND public.poc_bank_report_visible($1,$2) AND b.account_id=ANY($3::uuid[])
    AND t.data->>'bookingDate' BETWEEN $4 AND $5
    ORDER BY b.account_id,t.data->>'bookingDate',t.source_id COLLATE "C" LIMIT 5001`,[actor,id,ids,period.from,period.through]);
  if(items.rows.length>5000)throw financeInvalid('Mehr als 5.000 Buchungen. Bitte weniger Konten oder einen kürzeren Zeitraum wählen.');
  const documents=(await pool.query(`SELECT v.document_id id,v.id version,v.spec->>'filename' filename
    FROM poc_document_versions v JOIN poc_documents d ON d.id=v.document_id AND d.head=v.id
    WHERE v.case_id=$2 AND v.state='available' AND public.poc_case_capability($1,'viewDocuments')
    AND public.poc_bank_report_visible($1,$2) ORDER BY v.spec->>'filename',v.id LIMIT 1000`,[actor,id])).rows;
  const receipts=items.rows.length?(await pool.query(`SELECT DISTINCT ON (a->>'id',t->>'id') a->>'id' aid,t->>'id' tid,t->>'receiptVersion' version
    FROM poc_finance_snapshots s CROSS JOIN LATERAL jsonb_array_elements(s.data#>'{bankPeriod,accounts}') a
    CROSS JOIN LATERAL jsonb_array_elements(a->'transactions') t
    WHERE s.case_id=$2 AND public.poc_bank_report_visible($1,$2) AND public.poc_case_capability($1,'viewDocuments')
     AND a->>'id'=ANY($3::text[]) AND t->>'bookingDate' BETWEEN $4 AND $5
    ORDER BY a->>'id',t->>'id',s.revision DESC`,[actor,id,ids,period.from,period.through])).rows:[];
  const suggested=new Map(receipts.map(r=>[r.aid+':'+r.tid,r.version]));
  for(const a of selected){
   a.transactions=items.rows.filter(t=>t.account_id===a.id).map(t=>({...t.data,suggestedReceipt:suggested.get(a.id+':'+t.data.id)??''}));
   Object.assign(a,movement(a.transactions));
  }
  if((await pool.query('SELECT revision FROM poc_cases WHERE id=$2 AND public.poc_bank_report_visible($1,$2)',[actor,id])).rows[0]?.revision!==state.revision)throw stale();
  return {...result,accounts:selected,documents};
 },
 async freeze(actor,c){
  await canRead(pool,actor,c.caseId);
  return commitMutation(pool,{actor,caseId:c.caseId,mutationId:c.mutationId,operation:'finance.snapshot.v1',payload:[c]},async db=>{
   const id=randomUUID();
   let revision:number;
   try{
    revision=(await db.query('SELECT public.poc_bank_report_freeze($1,$2,$3,$4,$5,$6,$7) revision',
     [actor,c.caseId,c.expectedRevision,id,c.through,c.label,JSON.stringify(c)])).rows[0].revision;
   }catch(error){
    if((error as {code?:string}).code==='P0422')throw financeInvalid('Anfangssaldo plus Buchungen muss den Endsaldo ergeben. Auch die Auswahl der Konten und Belege prüfen.');
    throw error;
   }
   if(!revision)throw stale();
   const row=(await db.query('SELECT data FROM poc_finance_snapshots WHERE case_id=$1 AND id=$2',[c.caseId,id])).rows[0];
   // Reject an unusable statement before committing the snapshot, audit and event.
   financeTemplateData({snapshotId:id,caseId:c.caseId,sourceRevision:c.expectedRevision,day:c.through,title:row.data.title},row.data);
   const receipt:FinanceReceipt={caseId:c.caseId,mutationId:c.mutationId,revision,status:'committed',committedAt:new Date().toISOString(),
    operation:'finance.snapshot.v1',section:'snapshots',entry:id};
   return {receipt,eventType:'case.finance.snapshot',event:{caseId:c.caseId,snapshotId:id,revision}};
  });
 }
};}
