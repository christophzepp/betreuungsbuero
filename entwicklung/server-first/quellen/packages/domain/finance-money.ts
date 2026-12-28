import {financeInvalid} from '@betreuungsbuero/contracts/finance';
import {validDay} from '@betreuungsbuero/contracts/values';
// Historical decimal values are projected without rewriting them. Locale strings and float residue remain unresolved.
export function cents(value:unknown,empty=false):bigint|null{
 if(value===undefined||value===null||value==='')return empty?0n:null;
 if(typeof value!=='string'&&typeof value!=='number')return null;
 const text=String(value);if(text.trim()!==text||!/^-?(?:0|[1-9][0-9]{0,14})(?:\.[0-9]{1,2})?$/.test(text))return null;
 if(typeof value==='number'&&Math.abs(value)>Number.MAX_SAFE_INTEGER/100)return null;
 const [whole,fraction='']=text.split('.');return BigInt(whole+fraction.padEnd(2,'0'));
}
export function decimal(value:bigint){const v=value<0n?-value:value;return `${value<0n?'-':''}${v/100n}.${String(v%100n).padStart(2,'0')}`;}
export function sum(values:(bigint|null)[]){return values.some(v=>v===null)?null:values.reduce<bigint>((a,v)=>a+v!,0n);}
export function rounded(n:bigint,d:bigint){if(d<=0n)throw financeInvalid();const sign=n<0n?-1n:1n,v=n*sign;return sign*((v+d/2n)/d);}
export function monthlyTwelfths(value:unknown,interval:unknown){const amount=cents(value,true),factors:Record<string,bigint>={'täglich':365n,'wöchentlich':52n,'14-tägig':26n,'monatlich':12n,'vierteljährlich':4n,'halbjährlich':2n,'jährlich':1n},factor=typeof interval==="string"&&Object.hasOwn(factors,interval)?factors[interval]:null;return amount===null||!factor?null:amount*factor;}
export function monthly(value:unknown,interval:unknown){const v=monthlyTwelfths(value,interval);return v===null?null:rounded(v,12n);}
export function nextDay(day:string,interval:string,count=1){
 if(!validDay(day)||!Number.isSafeInteger(count)||count<0)throw financeInvalid();
 const date=new Date(day+'T00:00:00.000Z'),days:Record<string,number>={'täglich':1,'wöchentlich':7,'14-tägig':14,weekly:7,biweekly:14},months:Record<string,number>={'monatlich':1,'vierteljährlich':3,'halbjährlich':6,'jährlich':12,monthly:1,quarterly:3,yearly:12};
 // Legacy series used calendar overflow (31 January + one month -> March). Preserve that rule explicitly.
 if(Object.hasOwn(days,interval))date.setUTCDate(date.getUTCDate()+days[interval]*count);else if(Object.hasOwn(months,interval))date.setUTCMonth(date.getUTCMonth()+months[interval]*count);else throw financeInvalid('Unbekanntes Intervall.');
 if(!Number.isFinite(date.valueOf()))throw financeInvalid('Der Zeitraum ist zu groß.');const result=date.toISOString().slice(0,10);if(!validDay(result))throw financeInvalid('Der Zeitraum ist zu groß.');return result;
}
