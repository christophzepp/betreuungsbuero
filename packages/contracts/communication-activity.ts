export type ContactActivity={key:string;kind:'mail'|'draft'|'documentation'|'export'|'followup';id:string;caseId:string;date:string;title:string;text:string;state:string;communicationId?:string;section?:string};
export type ContactActivityPage={items:ContactActivity[];next:string|null};
