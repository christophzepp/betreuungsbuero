import type {Pool} from 'pg';
import {Fault} from '@betreuungsbuero/contracts';
import {normalizedIban,validIban,type ProviderAccount,type BankAssignment} from '@betreuungsbuero/contracts/finance-bank';
import {collection} from '@betreuungsbuero/domain/finance-ledger';
import {financeState} from './finance-read.ts';
export async function bankAssignments(pool:Pool,actor:string,id:string,providers?:ProviderAccount[]){
  const state=await financeState(pool,actor,id,'accounts');
  if(!state.can_write||!state.bank_manage)throw new Fault(403,'WRITE_FORBIDDEN','Kontozuordnungen benötigen Bankverwaltungsrechte.');
  if(!providers)return {revision:state.revision,items:[] as BankAssignment[]};
  const accounts=collection(state.data,'accounts');if(accounts.length>500)throw new Fault(422,'REPORT_LIMIT','Zu viele Konten für diese Zuordnungsübersicht.');
  const ibans=accounts.map(a=>normalizedIban(a.iban));
  const counts=(await pool.query(`SELECT upper(regexp_replace(a->>'iban','\\s','','g')) iban,count(*)::int n
    FROM poc_cases c CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(c.data->'banks')='array' THEN c.data->'banks' ELSE '[]' END) a
    WHERE public.poc_catalog_case(c.id) AND upper(regexp_replace(a->>'iban','\\s','','g'))=ANY($1::text[]) GROUP BY 1`,[ibans])).rows;
  const bindings=(await pool.query('SELECT provider_key,case_id,account_id FROM poc_bank_bindings WHERE provider_key=ANY($1::text[])',[providers.filter(p=>ibans.includes(p.iban)).map(p=>p.providerAccountKey)])).rows;
  const items:BankAssignment[]=accounts.map((a,i)=>{
    const iban=ibans[i],matches=providers.filter(p=>p.iban===iban),p=matches[0],binding=p&&bindings.find(b=>b.provider_key===p.providerAccountKey);
    let status:BankAssignment['status']=!validIban(iban)?'invalid':matches.length===0?'missing':matches.length!==1||counts.find(c=>c.iban===iban)?.n!==1||p.currency!=='EUR'?'ambiguous':'matched';
    if(binding)status=binding.case_id===id&&binding.account_id===a.__sfCareIdentity?'bound':'ambiguous';
    const matched=status==='matched'||status==='bound';
    return {entry:typeof a.__sfCareIdentity==='string'?'ref:'+a.__sfCareIdentity:String(i),label:String(a.institution??a.type??'Konto'),iban,status,providerAccountKey:matched?p.providerAccountKey:null,balance:matched?p.balance:null,balanceDay:matched?p.balanceDay:null};
  });
  return {revision:state.revision,items};
}
