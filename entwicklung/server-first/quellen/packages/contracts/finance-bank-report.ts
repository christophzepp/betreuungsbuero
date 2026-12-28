import type {BankTransaction,BankWindow} from './finance-bank.ts';

export type BankInventoryChoice={category:string;begin:string;end:string};
export type InventoryOption={key:string;label:string;side:'begin'|'end'};
export type BankPeriodChoice={
 id:string; openingBalance:string; closingBalance:string; checked:boolean;
 receipts:string[]; inventory?:BankInventoryChoice;
};
export type BankPeriodCommand=BankWindow&{
 caseId:string; expectedRevision:number; mutationId:string; label:string; accounts:BankPeriodChoice[];
};
export type ReportAccount={id:string;name:string;holder:string;iban:string;institution:string;type:string};
export type PreviewAccount=ReportAccount&{
 balance:string; balanceDate:string; transactions:(BankTransaction&{suggestedReceipt?:string})[];
 credit:string; debit:string; difference:string; similar:number;
};
export type BankReportPreview={
 revision:number; title:string; canWrite:boolean;
 options:InventoryOption[]; accounts:PreviewAccount[]; documents:{id:string;version:string;filename:string}[];
};
export type BankPeriod=BankWindow&{
 accounts:(ReportAccount&{inventory?:BankInventoryChoice;openingBalance:string;closingBalance:string;
  transactions:(BankTransaction&{receiptVersion:string;documentId:string})[]})[];
};
