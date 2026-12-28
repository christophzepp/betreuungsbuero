import type {BankTransaction,BankWindow} from './finance-bank.ts';
import type {BankOrder} from './finance-orders.ts';
export const services={sync:'Umsätze',balance:'Saldo',transfer:'Überweisung',scheduled:'Terminüberweisung',
 list:'Daueraufträge abrufen',create:'Dauerauftrag anlegen',edit:'Dauerauftrag ändern',delete:'Dauerauftrag löschen',batch:'Sammelüberweisung'};
export const expectationTypes={benefit:'Sozialleistung',pension:'Rente',rent:'Miete',energy:'Stromabschlag',other:'Sonstige Ausgabe'};
export const verdicts={executed:'Ausgeführt',rejected:'Abgelehnt',returned:'Zurückgegeben',clear:'Erneut prüfen'};
export type Proof={id:string;status:keyof typeof verdicts;note:string};
export type Expectation={id:string;kind:keyof typeof expectationTypes;match:string;amount:string;due:number;start:string};
export type BankEvent={seq:string;at:string;kind:'connect'|'sync'|'alias'|'suggest'|'verify'|'expect'|'remove'|'decision';
 item:Partial<BankWindow> & {alias?:string;capabilities?:(keyof typeof services)[];retentionDays?:number;
 gaps?: (BankWindow & {reason:'retention'|'balance'|'incomplete'})[];id?:string;expectation?:Expectation;proof?:Proof;opening?:string;closing?:string}};
export type CenterOrder=Pick<BankOrder,'id'|'payments'|'state'|'booking'>;
export type CenterAccount={
 cid:string;office:boolean;entry:string;title:string;revision:number;iban:string;institution:string;balance:string;day:string;
 bound:boolean;provider:string;manager:boolean;canPay:boolean;events:BankEvent[];orders:CenterOrder[];
 pending:number;recent:Pick<BankTransaction,'id'|'bookingDate'|'purpose'|'counterparty'|'amount'>[];debts:Record<string,unknown>[];periodCount:number;report:boolean;movement:string;
};
export type CenterKey=Pick<CenterAccount,'cid'|'office'|'entry'|'iban'|'revision'> & {seq:string};
export type DirectoryEntry={blz:string;name:string;city:string;host:string};
export type MonitorFilter=BankWindow & {today:string;days:number;floor:string};
export function accountSeq(a:CenterAccount){return a.events[0]?.seq??'0';}
