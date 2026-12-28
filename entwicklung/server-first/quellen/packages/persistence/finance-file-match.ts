import {normalizedIban} from '@betreuungsbuero/contracts/finance-bank';
import type {PoolClient} from 'pg';
import type {BankTransaction} from '@betreuungsbuero/contracts/finance-bank';
import {StatementReview,type Statement,type StatementCommand} from '@betreuungsbuero/contracts/finance-statement';
import {Fault} from '@betreuungsbuero/contracts';
import {financeInvalid} from '@betreuungsbuero/contracts/finance';
import {index,collection} from '@betreuungsbuero/domain/finance-ledger';

const key=(r:BankTransaction)=>r.bookingDate+'|'+r.amount;
const equal=(a:BankTransaction,b:BankTransaction)=>key(a)===key(b)&&a.valueDate===b.valueDate&&a.currency===b.currency&&
  a.purpose===b.purpose&&a.counterparty===b.counterparty;
type Match={sourceId:string;incoming:BankTransaction};
export async function fileMatch(db:PoolClient,actor:string,c:StatementCommand,s:Statement,data:Record<string,unknown>){
 const list=collection(data,'accounts'),account=list[index(list,c.entry)];

 if(!account||normalizedIban(String(account.iban??''))!==s.iban)throw financeInvalid('Das ausgewählte Konto stimmt nicht mit der IBAN im Auszug überein.');
 if(!account.providerKey)return {rows:s.transactions,links:[]};
 const days=[...new Set(s.transactions.map(r=>r.bookingDate))];
 const {rows:items}=await db.query(`SELECT t.data, l.incoming, f.incoming AS direct FROM poc_bank_transactions t
  JOIN poc_bank_bindings b USING(provider_key)
  JOIN poc_access a ON a.case_id=b.case_id AND a.actor=$1 AND a.can_write
  JOIN poc_bank_grants g ON g.actor=a.actor AND g.can_view AND g.can_manage
  LEFT JOIN poc_bank_file_links l ON l.provider_key=t.provider_key AND l.source_id=t.source_id AND l.format=$6
  LEFT JOIN poc_fints_booking_links f ON f.provider_key=t.provider_key AND f.source_id=t.source_id
  WHERE b.case_id=$2 AND t.provider_key=$3 AND b.account_id=$4 AND (t.data->>'bookingDate'=ANY($5::text[]) OR l.incoming->>'id'=ANY($7::text[]))
  ORDER BY t.source_id COLLATE "C" LIMIT 50001`,[actor,c.caseId,account.providerKey,account.__sfCareIdentity,days,s.format,s.transactions.map(t=>t.id)]);
 return compareSources(c,s,items);
}

export function compareSources(c:Pick<StatementCommand,'decisions'>,s:{format:Statement['format']|'hx';transactions:BankTransaction[]},items:{data:BankTransaction;incoming?:BankTransaction;direct?:BankTransaction}[]){
 const rows:BankTransaction[]=[],links:Match[]=[];
 if(items.length>50000)throw financeInvalid('Bitte den Auszug in kleinere Zeiträume aufteilen.');
 const known=new Map<string,BankTransaction>(),other=new Map<string,{data:BankTransaction;direct?:BankTransaction}[]>();
 for(const item of items){
  const t:BankTransaction=item.data;
  if(item.incoming)known.set(item.incoming.id,item.incoming);
  if(t.id.startsWith(s.format+':'))known.set(t.id,t);
  else if(!item.incoming){const group=other.get(key(t))??[];group.push(item);other.set(key(t),group);}
 }
 const pending:BankTransaction[]=[];
 for(const t of s.transactions){
  const old=known.get(t.id);
  if(old){if(!equal(old,t))throw new Fault(409,'FINANCE_CONFLICT','Die Buchungskennung gehört zu einer abweichenden Buchung.');continue;}
  const group=other.get(key(t));
  if(!group?.length){rows.push(t);continue;}
  const i=group.findIndex(r=>equal(r.data,t)||r.direct&&equal(r.direct,t));
  if(i>=0)links.push({sourceId:group.splice(i,1)[0].data.id,incoming:t});
  else pending.push(t);
 }
 let step=0;
 for(const t of pending){
  const group=other.get(key(t))!;
  if(!group.length){rows.push(t);continue;}
  const answer=c.decisions?.[step++];
  if(!answer)throw new StatementReview(t,group.map(r=>r.data));
  if(answer==='new'){rows.push(t);continue;}
  const i=group.findIndex(r=>r.data.id===answer);
  if(i<0)throw financeInvalid('Bitte den Abgleich erneut beginnen.');
  links.push({sourceId:group.splice(i,1)[0].data.id,incoming:t});
 }
 if(step!==(c.decisions?.length??0))throw financeInvalid();
 return {rows,links};
}
