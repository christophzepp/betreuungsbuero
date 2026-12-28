import {Fault} from './errors.ts';
import {financeInvalid,financeTarget} from './finance.ts';
import {uuidPattern,maxRevision} from './values.ts';
import type {BankTransaction} from './finance-bank.ts';
export type Statement={format:'camt'|'mt940';iban:string;transactions:BankTransaction[]};
export class StatementReview extends Fault{
 constructor(public incoming:BankTransaction,public candidates:BankTransaction[]){
  super(409,'FINANCE_CONFLICT','Eine gleich hohe Buchung mit demselben Buchungstag liegt bereits vor. Bitte die Zuordnung im Kontoauszugsimport prüfen.');
 }
}
export type StatementCommand={decisions?:string[];caseId:string;mutationId:string;expectedRevision:number;entry:string;text:string};
export function statementCommand(value:unknown):StatementCommand{
 if(!value||typeof value!=='object'||Array.isArray(value))throw financeInvalid();const c=value as StatementCommand;
 if(c.decisions!==undefined&&(!Array.isArray(c.decisions)||c.decisions.length>5000||c.decisions.some(v=>typeof v!=='string'||!v||v.length>200)))throw financeInvalid();
 if(Object.keys(c).filter(k=>k!=='decisions').sort().join(',')!=='caseId,entry,expectedRevision,mutationId,text'||!uuidPattern.test(c.caseId)||!uuidPattern.test(c.mutationId)||!Number.isSafeInteger(c.expectedRevision)||c.expectedRevision<1||c.expectedRevision>=maxRevision||!financeTarget(c.entry)||typeof c.text!=='string'||!c.text.trim()||new TextEncoder().encode(c.text).length>4*1024*1024||c.text.includes('\0'))throw financeInvalid('Kontoauszug und Fallstand prüfen (höchstens 4 MiB).');return c;
}

export type HibiscusDecisions={digest:string;decisions:string[]};
export class HibiscusReview extends StatementReview {
 constructor(incoming:BankTransaction,candidates:BankTransaction[],public digest:string){super(incoming,candidates);}
}
