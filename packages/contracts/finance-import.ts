import {financeInvalid,financeTarget} from './finance.ts';
import {uuidPattern,validDay,maxRevision} from './values.ts';
export type DebtImportCommand={caseId:string;mutationId:string;expectedRevision:number;begin:string;end:string;creditor:string;day:string;reason:string};
export type DebtSources={revision:number;begin:{entry:string;label:string}[];end:{entry:string;label:string}[]};
export function parseDebtImport(value:unknown):DebtImportCommand {
  if(!value||typeof value!=='object'||Array.isArray(value))throw financeInvalid();const c=value as DebtImportCommand;
  if(Object.keys(c).sort().join(',')!=='begin,caseId,creditor,day,end,expectedRevision,mutationId,reason'||!uuidPattern.test(c.caseId)||!uuidPattern.test(c.mutationId)||!Number.isSafeInteger(c.expectedRevision)||c.expectedRevision<1||c.expectedRevision>=maxRevision)throw financeInvalid();
  if(!validDay(c.day)||![c.creditor,c.reason].every(v=>typeof v==='string'&&v.trim()&&v.length<=2000&&!v.includes('\0'))||![c.begin,c.end].every(v=>v===''||financeTarget(v))||!c.begin&&!c.end)throw financeInvalid('Bitte Gläubiger, Datum, Begründung und mindestens eine Vermögensposition angeben.');
  return {...c,caseId:c.caseId.toLowerCase(),mutationId:c.mutationId.toLowerCase()};
}
