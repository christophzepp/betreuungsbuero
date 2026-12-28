export type FinanceTemplateData={
 schemaVersion:1;snapshotId:string;caseId:string;sourceRevision:number;day:string;title:string;
 templates:{id:string;sha256:string}[];
 accounting:{from?:string;through?:string;accounts:{id:string;name:string;iban?:string;institution?:string;type:string;currency:'EUR';holder:string;openingBalance:string;closingBalance:string;sourceIds:string[];transactions:{id:string;bookingDate:string;valueDate:string;type:string;counterparty:string;purpose:string;amount:string;currency:'EUR';balance:string;sourceId:string;receiptVersion:string;documentId?:string;originalId:string}[]}[]};
 assets:{begin:Record<string,unknown>[];end:Record<string,unknown>[];debtsBegin:Record<string,unknown>[];debtsEnd:Record<string,unknown>[]};
 totals:{assetsBegin:string;assetsEnd:string;debtsBegin:string;debtsEnd:string;netBegin:string;netEnd:string};
};
