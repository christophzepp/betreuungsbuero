import {financeInvalid} from '@betreuungsbuero/contracts/finance';
import {createHash} from 'node:crypto';
import {orderDates} from '@betreuungsbuero/contracts/finance-orders';
import type {OrderCommand} from '@betreuungsbuero/contracts/finance-orders';
const uuid=(source:string)=>{const h=createHash('sha256').update(source).digest('hex');return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-8${h.slice(17,20)}-${h.slice(20,32)}`;};
// A finite recurring instruction produces separately reviewable drafts. It never submits payments.
export function orderOccurrences(c:OrderCommand){
 if(!c.recurrence)return [c];
 const rows:OrderCommand[]=[];
 for(const day of orderDates(c.payments[0].date,c.recurrence)){
  rows.push({...c,id:rows.length?uuid(c.id+':'+day):c.id,payments:c.payments.map(p=>({...p,id:rows.length?uuid(p.id+':'+day):p.id,date:day})),note:`Zahlungsserie ${c.id}, ${c.recurrence.interval}, bis ${c.recurrence.through}`});
 }
 return rows;
}

// Separate bank confirmations are the default for FinTS transfers. Keep all
// created drafts in one transaction with a stable first ID for the receipt.
export function singleDrafts(orders:OrderCommand[]){
 if(orders.reduce((sum,o)=>sum+o.payments.length,0)>100)throw financeInvalid('Höchstens 100 einzelne Überweisungen pro Vorgang.');
 return orders.flatMap(o=>o.payments.map((p,i)=>({...o,id:i?uuid(o.id+':item:'+i):o.id,payments:[p],
  note:[o.note,'Einzelauftrag '+(i+1)+' von '+o.payments.length+' · Gruppe '+o.id].filter(Boolean).join(' · ')})));
}
