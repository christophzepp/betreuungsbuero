import { createHash } from 'node:crypto';
import type { Cell } from '@betreuungsbuero/contracts/migration';
export const digest = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');
export function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '['+value.map(canonical).join(',')+']';
  return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical((value as Record<string,unknown>)[key])).join(',')+'}';
}
export function textCell(value: string): Cell { return { type:'text',value:Buffer.from(value,'utf8').toString('hex') }; }
export function textValue(cell: Cell): string {
  if(cell.type!=='text')throw new Error('MIGRATION_TEXT_REQUIRED');
  return new TextDecoder('utf-8',{fatal:true}).decode(Buffer.from(cell.value,'hex'));
}
export function scalar(cell: Cell): string | null {
  if(cell.type==='null')return null;
  if(cell.type==='text')return textValue(cell);
  if(cell.type==='integer')return cell.value;
  throw new Error('MIGRATION_ID_TYPE');
}
export const identifier = (value: string) => '"'+value.replaceAll('"','""')+'"';
// Compare decimal values before/after JavaScript parsing; raw JSON remains archived separately.
export function jsonNumbersExact(raw:string):boolean {
  const decimal=(token:string)=>{
    const [mantissa,exponent='0']=token.toLowerCase().split('e'),negative=mantissa.startsWith('-'),digits=mantissa.replace(/^-/,'').replace('.','').replace(/^0+/,'');
    if(!digits)return negative?'-0':'0';const trim=digits.match(/0*$/)![0].length,fraction=mantissa.split('.')[1]?.length??0;
    return (negative?'-':'')+digits.slice(0,digits.length-trim)+'e'+String(BigInt(exponent)-BigInt(fraction)+BigInt(trim));
  };
  for(const match of raw.matchAll(/"(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g)){
    const token=match[0];if(token.startsWith('"'))continue;const number=Number(token);
    if(!Number.isFinite(number)||decimal(token)!==decimal(JSON.stringify(number)))return false;
  }return true;
}
