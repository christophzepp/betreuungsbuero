export type LegacyCell={kind:'text'|'number'|'date'|'boolean'|'formula';text:string};
export type LegacyWorkbook={date1904:boolean;sheets:{name:string;rows:LegacyCell[][]}[]};
export type LegacyGrid={sheet:string;header:string[];fields:Record<string,string[]>;list?:boolean;rowLabel?:string;end?:string[];hintKey?:string;firstColumn?:number;anchor?:string;labels?:Record<string,Record<string,string>>;json?:string[]};
