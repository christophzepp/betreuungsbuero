import type {BankTransaction} from '@betreuungsbuero/contracts/finance-bank';
import type {PaymentDraft} from '@betreuungsbuero/contracts/finance-payment';

export type Schedule = {unit:'M'|'W';interval:number;day:number;first:string;last:string};
export type Standing = Schedule & {id:string;name:string;iban:string;bic:string;amount:string;purpose:string};
export type Pending = {id:string;action:string;at:string;details:string};
export type StandingAction = 'create'|'edit'|'delete';
export type Claim = {caseId:string;entry:string;providerKey:string;expectedRevision:number;id:string;action:StandingAction;details:string};
export type BankObservation={iban:string;capabilities?:string[];retentionDays?:number;availableIbans?:string[];
  from?:string;through?:string;gaps?:{from:string;through:string;reason:'retention'|'incomplete'|'balance'}[]};
export interface FintsJournal {
  observe?(actor:string,caseId:string,entry:string,result:BankObservation):Promise<void>;
  check(actor:string,caseId:string,entry:string):Promise<{canPay:boolean;pending:Pending[]}>;
  claim(actor:string,c:Claim):Promise<number>;
  assertPending(actor:string,caseId:string,id:string):Promise<void>;
  finish(caseId:string,id:string,reference:string):Promise<void>;
  resolve(actor:string,caseId:string,entry:string,id:string,note:string,expectedRevision:number):Promise<void>;
}

export type FintsScope = {actor:string|null;session:string;caseId:string;entry:string};
export type Challenge = {type:'challenge';kind:'method'|'medium'|'tan'|'push'|'vop'|'send'|'bind'|'reconcile';message:string;preview?:BankTransaction[];
  options?:{value:string;label:string}[];image?:string;flicker?:string};
export type FintsView = {title:string;iban:string;institution:string;holder:string;revision:number;balance?:string;balanceDay?:string;
  blz:string;host:string;bound:boolean;canPay:boolean;pending:Pending[];transfer?:PaymentDraft;batch?:PaymentDraft[]};
export type Outcome =
  | {type:'challenge';prompt:Challenge;token:string;summary:string;sent:boolean}
  | {type:'done';message:string;window?:{from:string;through:string};balance?:string;balanceDay?:string;orders?:Standing[];listToken?:string;transactions?:BankTransaction[]};
export interface Fints {
  view(scope:FintsScope,orderId?:string):Promise<FintsView>;
  perform(scope:FintsScope,fields:Record<string,string>):Promise<Outcome>;
  close():void;
}

export type FintsRequest = {
  iban:string;blz:string;userId:string;customerId:string;pin:string;
  action:'connect'|'sync'|'list'|'transfer'|'batch'|StandingAction;
  batchId?:string;payments?:PaymentDraft[];
  from?:string;through?:string;payment?:PaymentDraft;schedule?:Schedule;original?:Standing;
};
export type FintsResult = BankObservation & {type:'result';iban:string;bic:string;holder:string;currency:'EUR';balance?:string;
  balanceDay?:string;references?:{id:string;endToEndId:string;iban:string}[];transactions?:BankTransaction[];orders?:Standing[];reference?:string};
export type BankReply = Challenge | FintsResult | {type:'error';code:string};
export interface BankDialog {
  receive(answer?:string):Promise<BankReply>;
  close():void;
}
export interface FintsTransport {
  directory?():{blz:string;name:string;city:string;host:string}[];
  host(blz:string):string;
  open(request:FintsRequest):Promise<BankDialog>;
}
