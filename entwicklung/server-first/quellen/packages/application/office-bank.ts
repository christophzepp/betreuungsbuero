import {statementCommand,type StatementCommand} from '@betreuungsbuero/contracts/finance-statement';
import {Fault} from '@betreuungsbuero/contracts';
import {bankWindow,normalizedIban,validIban,type BankTransaction,type BankWindow} from '@betreuungsbuero/contracts/finance-bank';
import {financeInvalid} from '@betreuungsbuero/contracts/finance';
import {orderCommand} from '@betreuungsbuero/contracts/finance-orders';
import {maxRevision} from '@betreuungsbuero/contracts/values';
import {actorId,resourceId} from './access.ts';
import {fints} from './fints.ts';
import type {FintsJournal,FintsTransport} from './fints-ports.ts';
import type {FinanceRepository} from './finance-ports.ts';

// Each office account has an independent revision and journal. Its own UUID
// is the scope key for the common dialog engine. No case is created or read.
export type OfficeBankAccounts=Pick<FinanceRepository,'bankAccount'|'read'|'change'|'orders'|'bankWindow'|'bankSync'|'bankAssignments'>;
export type OfficeAccountInput={id:string;institution:string;holder:string;iban:string;category:'geschaeftlich'|'privat'};
export type OfficeAccount=OfficeAccountInput & {bound:boolean;revision:number;bic:string;balance:string;balanceDay:string};
export type OfficeAccountPage={canManage:boolean;canPay:boolean;accounts:OfficeAccount[]};
export type OfficeEntry={id:string;data:BankTransaction;published:string|null;matches:{id:string;title:string;counterparty:string}[]};
export type OfficeSelection={id:string;choice:string};
export interface OfficeBankStore {
  repo:OfficeBankAccounts;
  journal:FintsJournal;
  index(actor:string,id?:string):Promise<OfficeAccountPage>;
  statement(actor:string,c:StatementCommand):Promise<void>;
  discard(actor:string,id:string,revision:number):Promise<void>;
  add(actor:string,input:OfficeAccountInput):Promise<void>;
  history(actor:string,id:string,window:BankWindow,offset:number,booking?:string):Promise<OfficeEntry[]>;
  publish(actor:string,id:string,expectedRevision:number,items:OfficeSelection[]):Promise<string[]>;
}

function clean(s:string){
 if(typeof s!=='string'||!s.trim()||s.length>120||/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(s))throw financeInvalid('Bitte Institut und Kontoinhaber prüfen.');
 return s.trim();
}
export function officeBank(store:OfficeBankStore,transport?:FintsTransport){
 const direct=transport?fints(store.repo,store.journal,transport):undefined;
 return {
  close(){direct?.close();},
  direct,
  accounts:(actor:string|null,id?:string)=>store.index(actorId(actor),id===undefined?undefined:resourceId(id)),
  importStatement(actor:string|null,value:unknown){
   const c=statementCommand(value);
   if(c.entry!=='ref:'+c.caseId)throw financeInvalid();
   return store.statement(actorId(actor),c);
  },
  discard(actor:string|null,id:string,revision:number){
   if(!Number.isSafeInteger(revision)||revision<1||revision>=maxRevision)throw financeInvalid();
   return store.discard(actorId(actor),resourceId(id),revision);
  },
  async add(actor:string|null,f:Record<string,string>){
   const iban=normalizedIban(f.iban),category=f.category,id=resourceId(f.id);
   if(!/^DE\d{20}$/.test(iban)||!validIban(iban)||!['geschaeftlich','privat'].includes(category))throw financeInvalid('Gültige deutsche IBAN und Kontokategorie auswählen.');
   await store.add(actorId(actor),{id,iban,institution:clean(f.institution),holder:clean(f.holder),category:category as OfficeAccountInput['category']});
   return id;
  },
  async history(actor:string|null,id:string,window:BankWindow,after='',booking?:string){
   if(after&&!/^[1-9]\d{0,8}$/.test(after))throw financeInvalid();
   const offset=Number(after),items=await store.history(actorId(actor),resourceId(id),bankWindow(window),offset,booking===undefined?undefined:resourceId(booking));
   return {items:items.slice(0,100),next:items.length>100?String(offset+100):null};
  },
  publish(actor:string|null,id:string,revision:number,items:OfficeSelection[]){
   if(!Number.isSafeInteger(revision)||revision<1||revision>=maxRevision||!items.length||items.length>100||
     new Set(items.map(i=>resourceId(i.id))).size!==items.length)throw financeInvalid('Wählen Sie bis zu 100 unterschiedliche Umsätze aus.');
   for(const item of items)if(item.choice!==''&&item.choice!=='separate')resourceId(item.choice);
   return store.publish(actorId(actor),resourceId(id),revision,items);
  },
  orders:(actor:string|null,id:string,after='')=>store.repo.orders.list(actorId(actor),resourceId(id),after?resourceId(after):''),
  async order(actor:string|null,command:unknown){
   const c=orderCommand(command);
   // Only the shared FinTS confirmation may reserve and submit a payment.
   if(c.action==='submit'||c.action==='create'&&c.account!=='ref:'+c.caseId)
     throw new Fault(409,'FINANCE_CONFLICT','Bitte den Auftrag im Onlinebanking des Bürokontos prüfen.');
   return store.repo.orders.change(actorId(actor),c);
  }
 };
}
export type OfficeBank=ReturnType<typeof officeBank>;
