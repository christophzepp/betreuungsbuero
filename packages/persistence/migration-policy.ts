import type { Cell,Table,LegacyRow,MigrationIssue,MigrationPolicy,JsonRule } from '@betreuungsbuero/contracts/migration';
import { parseJson } from '@betreuungsbuero/contracts/json';
import { validDay } from '@betreuungsbuero/contracts/values';
import { textValue,scalar,jsonNumbersExact } from './migration-values.ts';
import { validatePolicy } from './migration-policy-check.ts';
export function readPolicy(raw:string):MigrationPolicy {
  const p=parseJson(raw) as MigrationPolicy;
  validatePolicy(p);
  return p;
}
export function inspectJson(raw:string,rule:JsonRule):{value?:unknown;issues:{code:string;path:number[]}[]} {
  const issues:{code:string;path:number[]}[]=[];let value:unknown;
  const add=(code:string,path:number[])=>issues.push({code,path});
  try{value=parseJson(raw);}catch{return {issues:[{code:'INVALID_OR_AMBIGUOUS_JSON',path:[]}]};}
  function visit(v:unknown,r:JsonRule,path:number[]) {
    if(!r||typeof r!=='object'){add('JSON_RULE_INVALID',path);return;}
    if(r.type==='object'){
      if(!v||typeof v!=='object'||Array.isArray(v)||!r.properties){add('JSON_TYPE',path);return;}
      Object.keys(v).sort().forEach((key,i)=>{const rule=Object.hasOwn(r.properties,key)?r.properties[key]:undefined;if(!rule)add('UNKNOWN_JSON_FIELD',[...path,i]);else visit((v as Record<string,unknown>)[key],rule,[...path,i]);});return;
    }
    if(r.type==='array'){if(!Array.isArray(v)){add('JSON_TYPE',path);return;}v.forEach((item,i)=>visit(item,r.items,[...path,i]));return;}
    if(r.type==='null'){if(v!==null)add('JSON_TYPE',path);return;}
    if(typeof v!==r.type){add('JSON_TYPE',path);return;}
    if(typeof v==='number'&&(!Number.isFinite(v)||Number.isInteger(v)&&!Number.isSafeInteger(v)))add('UNSAFE_JSON_NUMBER',path);
    if(r.type==='string'&&typeof v==='string'){
      if(r.format==='day'&&!validDay(v))add('UNRESOLVED_DATE',path);
      if(r.format==='eur'&&!/^-?(?:0|[1-9]\d{0,14})\.\d{2}$(?![\s\S])/.test(v))add('UNRESOLVED_MONEY',path);
      if(r.values&&!r.values.includes(v))add('UNKNOWN_JSON_VALUE',path);
    }
  }
  if(!jsonNumbersExact(raw))add('UNSAFE_JSON_NUMBER',[]);
  visit(value,rule,[]);return {value,issues};
}
export function inspectRow(table:Table,row:LegacyRow,index:number,policy:MigrationPolicy):MigrationIssue[] {
  const issues:MigrationIssue[]=[],known=Object.hasOwn(policy.tables,table.name)?policy.tables[table.name]:undefined;
  for(let column=0;column<table.columns.length;column++){
    const location={table:index,row:row.ordinal,column},name=table.columns[column].name,rule=known&&Object.hasOwn(known.columns,name)?known.columns[name]:undefined,cell=row.cells[column];
    if(!rule){issues.push({...location,code:'UNKNOWN_COLUMN'});continue;}
    if(!rule.types.includes(cell.type)){issues.push({...location,code:'UNKNOWN_STORAGE_TYPE'});continue;}
    if(rule.values&&!rule.values.includes(scalar(cell)??''))issues.push({...location,code:'UNKNOWN_VALUE'});
    if(rule.json){
      if(cell.type!=='text'){issues.push({...location,code:'JSON_TYPE'});continue;}
      try{for(const issue of inspectJson(textValue(cell),rule.json).issues)issues.push({...location,...issue});}
      catch{issues.push({...location,code:'INVALID_UTF8'});}
    }
    if(policy.localOnlyUsers?.table===table.name&&policy.localOnlyUsers.online===table.columns[column].name&&scalar(cell)!=='1')issues.push({...location,code:'LOCAL_ONLY_ACCOUNT_REQUIRES_ASSIGNMENT'});
  }
  return issues;
}
export function jsonbCompatible(value:unknown):boolean {
  if(typeof value==='string')return !/[\u0000\uD800-\uDFFF]/u.test(value); // /u leaves valid surrogate pairs intact.
  if(typeof value==='number')return Number.isFinite(value)&&(!Number.isInteger(value)||Number.isSafeInteger(value));
  if(!value||typeof value!=='object')return true;
  return Object.entries(value).every(([k,v])=>jsonbCompatible(k)&&jsonbCompatible(v));
}
export function* jsonReferences(value:unknown,rule:JsonRule,path:number[]=[]):Generator<{table:string;column:string;value:string;path:number[]}>{
  if(rule.type==='string'&&rule.reference&&typeof value==='string'){yield {...rule.reference,value,path};return;}
  if(rule.type==='array'&&Array.isArray(value)){for(let i=0;i<value.length;i++)yield* jsonReferences(value[i],rule.items,[...path,i]);}
  if(rule.type==='object'&&value&&typeof value==='object'&&!Array.isArray(value)){
    const keys=Object.keys(value).sort();for(let i=0;i<keys.length;i++){const key=keys[i];if(Object.hasOwn(rule.properties,key))yield* jsonReferences((value as Record<string,unknown>)[key],rule.properties[key],[...path,i]);}
  }
}
