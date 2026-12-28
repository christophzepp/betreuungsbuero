export type FinanceExportFormat='csv'|'xlsx'|'ods';
export type FinanceReport={id:string;caseId:string;title:string;revision:number;day:string;capturedAt:string;tables?:{title:string;columns:string[];rows:string[][];total:string}[];sections:{title:string;rows:string[][];total:string}[]};
