import {Fault} from '@betreuungsbuero/contracts';
import {orderCommand,type BankOrder,type OrderCommand} from '@betreuungsbuero/contracts/finance-orders';
import type {PaymentDraft} from '@betreuungsbuero/contracts/finance-payment';
import type {FinanceReceipt} from '@betreuungsbuero/contracts/finance';
import {actorId,resourceId} from './access.ts';
export interface BankOrderRepository {
 get(actor:string,id:string,order:string):Promise<BankOrder>;
 list(actor:string,id:string,after:string):Promise<BankOrder[]>;
 change(actor:string,c:OrderCommand,token?:string):Promise<FinanceReceipt & {orderId:string;claimToken?:string}>;
 claimed(actor:string,id:string,order:string,token:string):Promise<{providerAccountKey:string;payments:PaymentDraft[];batch?:true} | null>;
 finish(id:string,order:string,token:string,providerId:string):Promise<void>;
}
export type SubmitOrders=(providerAccountKey:string,payments:PaymentDraft[])=>Promise<{providerId:string}>;
export function bankOrders(repo:BankOrderRepository,submit?:SubmitOrders){return {
 reviewOrder:(actor:string|null,id:string,order:string)=>repo.get(actorId(actor),resourceId(id),resourceId(order)),
 orders:(actor:string|null,id:string,after='')=>repo.list(actorId(actor),resourceId(id),after?resourceId(after):''),
 async order(actor:string|null,value:unknown){
  const who=actorId(actor),c=orderCommand(value);
  if(c.action!=='submit')return repo.change(who,c);
  if(!submit)throw new Fault(503,'FINANCE_UNAVAILABLE','Die Zahlungsanbindung ist nicht freigeschaltet.');
  const current=await repo.get(who,c.caseId,c.id);
  if(current.direct||current.batch)throw new Fault(409,'FINANCE_CONFLICT','Bitte diesen Auftrag im direkten Onlinebanking mit der Bank freigeben.');
  // Commit uncertainty before any network effect. A lost acknowledgement never permits another submit.
  const token=crypto.randomUUID(),receipt=await repo.change(who,c,token);
  if(receipt.claimToken!==token)return receipt;
  const order=await repo.claimed(who,c.caseId,c.id,token);if(!order||order.batch)return receipt;
  try{const result=await submit(order.providerAccountKey,order.payments);
   if(typeof result.providerId!=='string'||!result.providerId.trim()||result.providerId.length>200||result.providerId.includes('\0'))return receipt;
   await repo.finish(c.caseId,c.id,token,result.providerId);
  }catch{/* Unknown bank effect remains durable. No automatic or user-triggered resend of this order. */}
  return receipt;
 },
};}
