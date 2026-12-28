import {financeInvalid} from './finance.ts';
import {uuidPattern} from './values.ts';
export type DebtProposal={versionId:string;values:Record<string,string>;warnings:string[];evidence:{field:string;line:string}[]};
export function proposalSource(version:unknown,text:unknown):asserts text is string{
 if(typeof version!=='string'||!uuidPattern.test(version)||typeof text!=='string'||!text.trim()||text.length>50000||text.includes('\0'))throw financeInvalid('Eine feste Belegversion und höchstens 50.000 Zeichen Dokumenttext sind erforderlich.');
}
// AP19's OCR/analysis output enters the same reviewed proposal boundary as pasted document text.
export interface DebtAnalysisPort {readText(actor:string,caseId:string,versionId:string):Promise<string>}
