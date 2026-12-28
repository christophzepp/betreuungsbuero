import {validIban,bankBatch,providerAccounts,type BankTransaction,type BankWindow} from '@betreuungsbuero/contracts/finance-bank';
import type {BookingLink,FinanceRepository} from './finance-ports.ts';
import type {FintsResult,Challenge} from './fints-ports.ts';
import {malformed} from './fints-input.ts';

export function verifyResult(data:FintsResult,iban:string,providerAccountKey:string) {
  if(data.iban!==iban||data.currency!=='EUR'||(data.balance===undefined)!==(data.balanceDay===undefined))throw malformed();
  return providerAccounts([{iban,bic:data.bic,holder:data.holder,providerAccountKey,name:'FinTS',currency:data.currency,
    balance:data.balance??null,balanceDay:data.balanceDay??null}])[0];
}

function identity(t:BankTransaction) {
  return JSON.stringify([t.bookingDate,t.valueDate,t.amount,t.counterparty,t.purpose,t.currency]);
}
function key(t:BankTransaction){return t.bookingDate+'|'+t.amount;}

// Match one-to-one. Two equal payments are two bookings, even when the bank
// supplies no references. Never merge across sources on amount/date alone.
export function reconciliation(providerAccountKey:string,window:BankWindow,rows:BankTransaction[]|undefined,saved:BankTransaction[]){
  if(!Array.isArray(rows)||rows.length>50000)throw malformed();
  for(let i=0;i<rows.length;i+=5000)bankBatch({providerAccountKey,transactions:rows.slice(i,i+5000)});
  const ids=new Set<string>(),existing=new Map<string,BankTransaction>(),legacy=new Map<string,BankTransaction[]>();
  for(const t of saved){
    if(t.id.startsWith('ft:'))existing.set(t.id,t);
    else {const k=key(t),group=legacy.get(k)??[];group.push(t);legacy.set(k,group);}
  }
  const fresh:BankTransaction[]=[],unmatched:BankTransaction[]=[],links:BookingLink[]=[];
  function match(group:BankTransaction[],index:number,incoming:BankTransaction){
    if(!Number.isInteger(index)||!group[index])throw malformed();
    links.push({sourceId:group.splice(index,1)[0].id,incoming});
  }
  for(const t of rows){
    if(!t.id.startsWith('ft:')||ids.has(t.id)||t.bookingDate<window.from||t.bookingDate>window.through)throw malformed();
    ids.add(t.id);
    const previous=existing.get(t.id);
    if(previous){
      if(identity(t)!==identity(previous))throw malformed();
      continue;
    }
    const group=legacy.get(key(t));
    if(!group?.length){fresh.push(t);continue;}
    const same=group.findIndex(old=>identity(t)===identity(old));
    if(same>=0)match(group,same,t);
    else unmatched.push(t);
  }
  let index=0;
  function next(answer?:string):Challenge|undefined{
    while(index<unmatched.length){
      const t=unmatched[index],group=legacy.get(key(t))!;
      if(group.length&&!answer){
        return {type:'challenge',kind:'reconcile',message:'Eine frühere Buchung hat denselben Betrag und Buchungstag. Ist der neue Umsatz bereits enthalten? Die Auswahl wird nach dem letzten Vergleich gespeichert.',
          preview:[t,...group],options:[{value:'include',label:'Eigener Umsatz – zusätzlich übernehmen'},
            ...group.map((_,i)=>({value:String(i),label:'Bereits enthalten – bisherige Buchung '+(i+1)+' behalten'}))]};
      }
      if(!group.length||answer==='include')fresh.push(t);
      else match(group,Number(answer),t);
      answer=undefined;index++;
    }
  }
  return {next,fresh,links};
}

export async function saveBookings(repo:Pick<FinanceRepository,'read'|'bankAccount'|'orders'|'bankAssignments'|'change'|'bankWindow'|'bankSync'>,actor:string,caseId:string,entry:string,
  revision:number,providerAccountKey:string,window:BankWindow,rows:BankTransaction[],result:FintsResult,links:BookingLink[]){
  // The existing writer accepts at most 5,000 bookings per atomic mutation.
  // Stable source IDs make restarting an interrupted large import idempotent.
  const references=result.references??[],seen=new Set<string>();
  if(!Array.isArray(references)||references.length>50000)throw malformed();
  for(const r of references){
    if(!r||typeof r.id!=='string'||!r.id.startsWith('ft:')||seen.has(r.id)||typeof r.iban!=='string'||
      r.iban.length>34||typeof r.endToEndId!=='string'||r.endToEndId.length>35||/[\u0000-\u001f]/.test(r.endToEndId))throw malformed();
    seen.add(r.id);
  }
  for(let i=0;i<Math.max(rows.length,links.length);i+=5000){
    const transactions=rows.slice(i,i+5000),matched=links.slice(i,i+5000);
    const ids=new Set([...transactions,...matched.map(l=>l.incoming)].filter(t=>t.amount.startsWith('-')).map(t=>t.id));
    const receipt=await repo.bankSync(actor,{caseId,entry,mutationId:crypto.randomUUID(),expectedRevision:revision,window},
      {providerAccountKey,transactions},matched,references.filter(r=>ids.has(r.id)&&validIban(r.iban)));
    revision=receipt.revision;
  }
  if(result.balance!==undefined&&result.balanceDay){
    const current=await repo.read(actor,caseId,'accounts','',entry,'0',{q:'',category:'',status:'',year:'',receiptAfter:''});
    const old=current.record?.values;
    if(old&&(!old.balanceDate||String(old.balanceDate)<=result.balanceDay)&&
      (old.balance!==result.balance||old.balanceDate!==result.balanceDay)){
      await repo.change(actor,{caseId,section:'accounts',entry,parent:'',action:'change',expectedRevision:revision,
        mutationId:crypto.randomUUID(),reason:'Gebuchter Saldo laut FinTS',changes:{balance:result.balance,balanceDate:result.balanceDay}});
    }
  }
}
